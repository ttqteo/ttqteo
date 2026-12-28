#!/usr/bin/env node
// Scripted scenario of the built site.
//
//   node scripts/e2e/run.mjs [--only <prefix>] [--skip-build]
//
// Starts a fake Supabase on localhost, builds the site against it with
// `next build` (in a worktree whose `node_modules` is a link out of the project it
// first replaces the link with an install of its own, see `ensureLocalModules`),
// starts `next start`, opens a real browser and runs every file in
// scripts/e2e/steps in name order. A step file exports `steps`, an array of
// `{ name, run(ctx), timeoutMs?, freshSite? }`; see `makeContext` below for what
// `ctx` holds. `freshSite: true` restarts `next start` before the step runs (what
// it is for is explained where the runner does it). Nothing
// here talks to the real Supabase project: the fake's address is put in the
// child's environment, which wins over `.env`.
//
// Exit codes: 0 all steps passed, 1 a step or the build or the site failed,
// 2 the command line or a missing earlier build, 3 no browser could start.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { ADMIN_EMAIL, startFakeSupabase } from "./fake-supabase.mjs";
import { outsideModulesLink } from "./modules-link.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const stepsDir = path.join(here, "steps");
const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
const buildStateFile = path.join(root, ".next", "e2e-build.json");

const BUILD_TIMEOUT_MS = 15 * 60_000;
const INSTALL_TIMEOUT_MS = 15 * 60_000;
const SITE_START_TIMEOUT_MS = 90_000;
const STEP_TIMEOUT_MS = 120_000;

class RunnerError extends Error {
  constructor(message, exitCode = 1) {
    super(message);
    this.exitCode = exitCode;
  }
}

const say = (line) => console.log(`e2e: ${line}`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "x";

// ------------------------------------------------------------- arguments

function parseArgs(argv) {
  const args = { only: null, skipBuild: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--skip-build") args.skipBuild = true;
    else if (arg === "--only") args.only = argv[++i] ?? "";
    else if (arg.startsWith("--only=")) args.only = arg.slice("--only=".length);
    else if (arg === "--help" || arg === "-h") {
      console.log("usage: node scripts/e2e/run.mjs [--only <file prefix>] [--skip-build]");
      process.exit(0);
    } else throw new RunnerError(`unknown argument: ${arg}`, 2);
  }
  if (args.only === "") throw new RunnerError("--only needs a file prefix, for example --only 00", 2);
  return args;
}

// ----------------------------------------------------- processes and ports

const children = new Set();

function killTreeNow(child) {
  if (!child.pid) return;
  if (process.platform === "win32") {
    // `next` forks workers; taskkill /T takes the whole tree down.
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    return;
  }
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    try {
      process.kill(child.pid, "SIGKILL");
    } catch {
      // already gone
    }
  }
}

function killAll() {
  for (const child of children) killTreeNow(child);
}

async function stopChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((resolve) => child.once("exit", resolve));
  killTreeNow(child);
  await Promise.race([exited, sleep(10_000)]);
}

function spawnNode(args, { env, logFile }) {
  const log = fs.openSync(logFile, "a");
  const child = spawn(process.execPath, args, {
    cwd: root,
    env,
    stdio: ["ignore", log, log],
    windowsHide: true,
    // Its own process group, so one kill reaches the workers it forks (taskkill /T does that on Windows).
    detached: process.platform !== "win32",
  });
  fs.closeSync(log);
  children.add(child);
  child.once("exit", () => children.delete(child));
  return child;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

const tail = (file, lines = 40) => {
  try {
    return fs.readFileSync(file, "utf8").split(/\r?\n/).slice(-lines).join("\n");
  } catch {
    return "(no log)";
  }
};

// -------------------------------------------------------------- the browser

async function launchBrowser() {
  const attempts = [
    ["Chrome", { channel: "chrome" }],
    ["Edge", { channel: "msedge" }],
    ["Playwright Chromium", {}],
  ];
  const reasons = [];
  for (const [label, options] of attempts) {
    try {
      const browser = await chromium.launch({ headless: true, ...options });
      return { browser, label };
    } catch (error) {
      reasons.push(`${label}: ${String(error?.message ?? error).split("\n").find((l) => l.trim()) ?? "failed"}`);
    }
  }
  throw new RunnerError(`no browser could start. ${reasons.join(" | ")}`, 3);
}

// ----------------------------------------------------------- the dependencies

const INSTALL_COMMAND = "CI=1 pnpm install --frozen-lockfile --prefer-offline";

/**
 * Turbopack cannot build from a project whose `node_modules` is a link that leaves
 * it (an engine worktree gets a junction into the main checkout, on another
 * drive). Replace such a link with an install of the project's own. Only the
 * link is removed, never what it points to. A real `node_modules`, the one in the
 * main checkout, is left alone and nothing is installed.
 */
async function ensureLocalModules(outDir) {
  const target = outsideModulesLink(root);
  if (!target) return;
  say(`node_modules links to ${target}, outside the project, which Turbopack cannot build from; installing a local copy`);
  // unlinkSync removes a link or a junction itself; it does not reach into the target.
  fs.unlinkSync(path.join(root, "node_modules"));

  const logFile = path.join(outDir, "install.log");
  say(`pnpm install --frozen-lockfile --prefer-offline (log: ${logFile})`);
  const started = Date.now();
  const env = { ...process.env, CI: "1" };
  // NODE_ENV=production would make pnpm leave out the dev dependencies the build needs.
  delete env.NODE_ENV;
  const log = fs.openSync(logFile, "a");
  const child = spawn("pnpm", ["install", "--frozen-lockfile", "--prefer-offline"], {
    cwd: root,
    env,
    stdio: ["ignore", log, log],
    windowsHide: true,
    // pnpm is a .cmd shim on Windows, which only a shell can start.
    shell: process.platform === "win32",
    detached: process.platform !== "win32",
  });
  fs.closeSync(log);
  children.add(child);
  child.once("exit", () => children.delete(child));
  const result = await new Promise((resolve) => {
    const timer = setTimeout(() => {
      killTreeNow(child);
      resolve("timeout");
    }, INSTALL_TIMEOUT_MS);
    child.once("error", (error) => {
      clearTimeout(timer);
      fs.appendFileSync(logFile, `\ncould not start pnpm: ${error.message}\n`);
      resolve("error");
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
  if (result !== 0) {
    console.error(tail(logFile));
    const why = result === "timeout" ? "timed out" : result === "error" ? "could not start" : `exit ${result}`;
    throw new RunnerError(
      `pnpm install failed (${why}), see ${logFile}. node_modules no longer links to ${target}: run ` +
        `\`${INSTALL_COMMAND}\` in ${root} before trying again`,
    );
  }
  say(`install ok in ${Math.round((Date.now() - started) / 1000)}s`);
}

// ----------------------------------------------------------------- the build

function childEnv(fake) {
  const env = { ...process.env };
  // A NODE_ENV of the caller (a test runner sets "test") would change what `next build` does.
  delete env.NODE_ENV;
  return Object.assign(env, {
    NEXT_PUBLIC_SUPABASE_URL: fake.url,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: fake.anonKey,
    ADMIN_EMAIL,
    SUPABASE_SERVICE_ROLE_KEY: "",
    NEXT_TELEMETRY_DISABLED: "1",
  });
}

async function build(fake, outDir) {
  const logFile = path.join(outDir, "build.log");
  // The fetch cache is keyed by URL, which holds the fake's port, so a stale
  // entry could only come from a run on the same port. Dropping it makes sure
  // the build reads from the fake and not from a file.
  fs.rmSync(path.join(root, ".next", "cache", "fetch-cache"), { recursive: true, force: true });
  say(`building the site against the fake (log: ${logFile})`);
  const started = Date.now();
  const child = spawnNode([nextBin, "build"], { env: childEnv(fake), logFile });
  const code = await new Promise((resolve) => {
    const timer = setTimeout(() => {
      killTreeNow(child);
      resolve("timeout");
    }, BUILD_TIMEOUT_MS);
    child.once("exit", (c) => {
      clearTimeout(timer);
      resolve(c);
    });
  });
  if (code !== 0) {
    console.error(tail(logFile));
    throw new RunnerError(`next build failed (${code === "timeout" ? "timed out" : `exit ${code}`}), see ${logFile}`);
  }
  fs.mkdirSync(path.dirname(buildStateFile), { recursive: true });
  fs.writeFileSync(buildStateFile, JSON.stringify({ supabasePort: fake.port, builtAt: new Date().toISOString() }));
  const seconds = Math.round((Date.now() - started) / 1000);
  const queries = fake.requests({ prefix: "/rest/v1/blogs" }).length;
  say(`build ok in ${seconds}s, the fake got ${queries} blogs queries`);
  if (queries === 0) {
    throw new RunnerError("the build never asked the fake for posts, so it did not use the fake Supabase address");
  }
}

function realSupabaseHost() {
  try {
    const text = fs.readFileSync(path.join(root, ".env"), "utf8");
    const match = /^\s*NEXT_PUBLIC_SUPABASE_URL\s*=\s*["']?([^"'\r\n#]+)/m.exec(text);
    return match ? new URL(match[1].trim()).host : null;
  } catch {
    return null;
  }
}

/** The built output must hold the fake's address and never the one in `.env`. */
function checkBuildOutput(fake) {
  const realHost = realSupabaseHost();
  const fakeHost = new URL(fake.url).host;
  const needles = [Buffer.from(fakeHost), ...(realHost && realHost !== fakeHost ? [Buffer.from(realHost)] : [])];
  const found = [0, 0];
  const realHits = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "cache") walk(file);
      } else if (!entry.name.endsWith(".map")) {
        const data = fs.readFileSync(file);
        if (data.includes(needles[0])) found[0] += 1;
        if (needles[1] && data.includes(needles[1])) {
          found[1] += 1;
          if (realHits.length < 5) realHits.push(path.relative(root, file));
        }
      }
    }
  };
  for (const part of ["static", "server"]) {
    const dir = path.join(root, ".next", part);
    if (fs.existsSync(dir)) walk(dir);
  }
  if (found[1] > 0) {
    throw new RunnerError(`the built output holds the Supabase address from .env (${realHits.join(", ")})`);
  }
  if (found[0] === 0) {
    throw new RunnerError(`the built output does not hold the fake's address ${fakeHost}`);
  }
  say(`build output holds the fake's address in ${found[0]} files and not the one from .env`);
}

// ------------------------------------------------------------------ the site

async function waitForSite(baseUrl, child, logFile) {
  const deadline = Date.now() + SITE_START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) return { ok: false, log: tail(logFile) };
    try {
      const res = await fetch(`${baseUrl}/api/version`, { signal: AbortSignal.timeout(3000) });
      if (res.ok) return { ok: true };
    } catch {
      // not listening yet
    }
    await sleep(300);
  }
  return { ok: false, log: `timed out after ${SITE_START_TIMEOUT_MS / 1000}s\n${tail(logFile)}` };
}

async function startSite(fake, outDir) {
  // `next start` keeps the pages it made in this folder, and a later server reads
  // them: `freshSite` and a run with --skip-build would see the posts of earlier
  // steps. The build writes nothing here.
  fs.rmSync(path.join(root, ".next", "server", "route-cache"), { recursive: true, force: true });
  const logFile = path.join(outDir, "site.log");
  let last = "";
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const port = await freePort();
    // Next builds `request.url` with the host `localhost` whatever Host header
    // the browser sent, and /auth/callback redirects to that origin. A browser
    // on 127.0.0.1 would lose its cookie there, so the site is visited as
    // `localhost`. It still listens on the loopback address only.
    const baseUrl = `http://localhost:${port}`;
    fake.setSiteUrl(baseUrl);
    const child = spawnNode([nextBin, "start", "-p", String(port), "-H", "127.0.0.1"], {
      env: childEnv(fake),
      logFile,
    });
    const ready = await waitForSite(baseUrl, child, logFile);
    if (ready.ok) return { baseUrl, child, logFile };
    await stopChild(child);
    last = ready.log;
    // Another worktree may have taken the port between picking and listening.
    if (!/EADDRINUSE/.test(last)) break;
  }
  console.error(last);
  throw new RunnerError(`next start did not come up, see ${logFile}`);
}

// --------------------------------------------------------------- the steps

function sessionCookies(baseUrl, supabaseUrl, session) {
  const name = `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  const size = 3180; // @supabase/ssr splits a longer cookie into name.0, name.1, ...
  if (value.length <= size) return [{ name, value, url: baseUrl }];
  const parts = [];
  for (let i = 0; i * size < value.length; i += 1) {
    parts.push({ name: `${name}.${i}`, value: value.slice(i * size, (i + 1) * size), url: baseUrl });
  }
  return parts;
}

/**
 * Makes `goto` and `reload` of a page wait out React's hidden copy. Streamed
 * content arrives in a `<div hidden id="S:n">` that React moves into place a
 * little later. A page that hydrates first draws the content itself, so for a
 * moment it is in the document twice and a strict locator of a step finds both.
 * No new copy can arrive after `load`, so waiting for none to be left is enough.
 * A copy that never leaves fails the step at the context's default timeout.
 */
function waitOutHiddenCopy(page) {
  for (const method of ["goto", "reload"]) {
    const load = page[method].bind(page);
    page[method] = async (...args) => {
      const response = await load(...args);
      await page.waitForFunction(() => !document.querySelector('[hidden][id^="S:"]'));
      return response;
    };
  }
}

/**
 * What a step gets:
 *   page, context      Playwright page and its (fresh) browser context. `goto`
 *                      and `reload` of every page of the context return once
 *                      React's hidden copy of the content is gone
 *   baseUrl            where the site answers
 *   shot(name, opts)   screenshot of the state the step names; { fullPage: true }
 *                      takes the whole page, not just the viewport
 *   login              as(user, opts), asAdmin(opts), asOtherUser(opts), asNobody():
 *                      sets or clears the Supabase session cookie of the context
 *   users              { admin, other }, the fake's two users
 *   fake               the fake Supabase, see fake-supabase.mjs (seedBlog, blog, blogs,
 *                      updateBlog, oauth.*, requests(), issueSession, setGoogleUser)
 *   siteLog()          what the site process printed so far
 *   outDir             where the PNGs go
 */
function makeContext({ step, page, context, baseUrl, fake, site, outDir, shots }) {
  const used = new Map();
  const login = {
    async as(user, opts) {
      await context.clearCookies();
      const session = fake.issueSession(user, opts);
      await context.addCookies(sessionCookies(baseUrl, fake.url, session));
      return session;
    },
    asAdmin: (opts) => login.as(fake.users.admin, opts),
    asOtherUser: (opts) => login.as(fake.users.other, opts),
    asNobody: () => context.clearCookies(),
  };
  return {
    step,
    page,
    context,
    baseUrl,
    fake,
    users: fake.users,
    login,
    outDir,
    siteLog: () => tail(site.logFile, 100_000),
    async shot(name, options = {}) {
      const base = `${slug(step)}--${slug(name)}`;
      const count = (used.get(base) ?? 0) + 1;
      used.set(base, count);
      const file = `${base}${count > 1 ? `-${count}` : ""}.png`;
      await (options.page ?? page).screenshot({
        path: path.join(outDir, file),
        fullPage: options.fullPage === true,
      });
      shots.push({ step, name, file });
      return file;
    },
  };
}

async function loadStepFiles(only) {
  const files = fs
    .readdirSync(stepsDir)
    .filter((f) => f.endsWith(".mjs") && (!only || f.startsWith(only)))
    .sort();
  if (files.length === 0) {
    throw new RunnerError(`no step file in ${stepsDir} starts with "${only}"`, 2);
  }
  const loaded = [];
  for (const file of files) {
    const mod = await import(pathToFileURL(path.join(stepsDir, file)).href);
    if (!Array.isArray(mod.steps)) throw new RunnerError(`${file} must export an array named "steps"`, 2);
    for (const step of mod.steps) {
      if (typeof step?.name !== "string" || typeof step?.run !== "function") {
        throw new RunnerError(`${file}: every step needs a name and a run function`, 2);
      }
      loaded.push({ file, ...step });
    }
  }
  return loaded;
}

async function runStep(step, env) {
  const { browser, fake, baseUrl, site, outDir, shots, unhandled } = env;
  const consoleErrors = [];
  const record = (text) => consoleErrors.push(text);
  fake.reset();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    reducedMotion: "reduce",
  });
  context.setDefaultTimeout(15_000);
  context.on("page", (p) => {
    waitOutHiddenCopy(p);
    p.on("console", (msg) => {
      if (msg.type() === "error") record(`console.error ${p.url()}: ${msg.text()}`);
    });
    p.on("pageerror", (error) => record(`pageerror ${p.url()}: ${error.message}`));
  });
  const page = await context.newPage();
  const ctx = makeContext({ step: step.name, page, context, baseUrl, fake, site, outDir, shots });
  const started = Date.now();
  let failure = null;
  let timer;
  // A step that runs past its timeout keeps going until its context is closed,
  // and its calls then reject; that must not reach the process as an unhandled rejection.
  const running = (async () => step.run(ctx))();
  running.catch(() => {});
  try {
    await Promise.race([
      running,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`step timed out after ${(step.timeoutMs ?? STEP_TIMEOUT_MS) / 1000}s`)),
          step.timeoutMs ?? STEP_TIMEOUT_MS,
        );
      }),
    ]);
  } catch (error) {
    failure = error;
  } finally {
    clearTimeout(timer);
  }
  if (failure) {
    const base = slug(step.name);
    try {
      const file = `${base}--FAILED.png`;
      await page.screenshot({ path: path.join(outDir, file) });
      shots.push({ step: step.name, name: "FAILED", file, failed: true });
    } catch {
      // the page may be gone
    }
    fs.writeFileSync(path.join(outDir, `${base}--console-errors.txt`), `${consoleErrors.join("\n")}\n`);
  }
  unhandled.push(...fake.unhandled());
  await context.close().catch(() => {});
  return { failure, seconds: (Date.now() - started) / 1000, consoleErrors };
}

// ---------------------------------------------------------------------- main

async function run(args) {
  const outDir = process.env.ARC_FINAL_OUT
    ? path.resolve(process.env.ARC_FINAL_OUT)
    : fs.mkdtempSync(path.join(os.tmpdir(), "ttqteo-e2e-"));
  fs.mkdirSync(outDir, { recursive: true });
  say(`output in ${outDir}`);

  const stepList = await loadStepFiles(args.only);

  let savedPort;
  if (args.skipBuild) {
    if (!fs.existsSync(path.join(root, ".next", "BUILD_ID")) || !fs.existsSync(buildStateFile)) {
      throw new RunnerError("--skip-build needs an earlier run of this script in this folder, which left a build", 2);
    }
    savedPort = JSON.parse(fs.readFileSync(buildStateFile, "utf8")).supabasePort;
  }

  // Fail before the long build when there is no browser.
  const { browser, label } = await launchBrowser();
  say(`browser: ${label}`);
  const closers = [() => browser.close().catch(() => {})];
  const shots = [];

  try {
    // The fake's port is baked into the build, so it is taken first and kept.
    let fake;
    try {
      fake = await startFakeSupabase({ port: savedPort ?? 0 });
    } catch (error) {
      if (savedPort && error?.code === "EADDRINUSE") {
        throw new RunnerError(
          `port ${savedPort} of the last build's fake Supabase is taken; run without --skip-build to build again`,
          2,
        );
      }
      throw error;
    }
    closers.push(() => fake.close());
    say(`fake Supabase on ${fake.url}`);

    if (!args.skipBuild) {
      await ensureLocalModules(outDir);
      await build(fake, outDir);
      checkBuildOutput(fake);
    }

    let site = await startSite(fake, outDir);
    // The closer reads `site` when it runs, so it stops the site that is up then.
    closers.push(() => stopChild(site.child));
    say(`site on ${site.baseUrl}`);

    const unhandled = [];
    const env = { browser, fake, baseUrl: site.baseUrl, site, outDir, shots, unhandled };
    let passed = 0;
    let failed = 0;
    let used = false; // an earlier step may have written, which `freshSite` guards against
    for (const step of stepList) {
      if (step.freshSite && used) {
        // `next start` cannot rebuild a page with `dynamicParams = false` (the
        // series hub) once a write has called revalidatePath: it answers 404
        // and keeps the 404. Vercel serves it from its own cache, so only this
        // runner sees it. A new server reads the build's pages again.
        await stopChild(site.child);
        site = await startSite(fake, outDir);
        env.site = site;
        env.baseUrl = site.baseUrl;
        say(`site restarted for "${step.name}" on ${site.baseUrl}`);
      }
      used = true;
      const result = await runStep(step, env);
      if (result.failure) {
        failed += 1;
        console.log(`FAIL ${step.name} (${result.seconds.toFixed(1)}s): ${result.failure?.message ?? result.failure}`);
        if (result.failure?.stack) console.log(result.failure.stack.split("\n").slice(1, 6).join("\n"));
        if (result.consoleErrors.length) console.log(`     ${result.consoleErrors.length} console errors, see ${slug(step.name)}--console-errors.txt`);
      } else {
        passed += 1;
        console.log(`PASS ${step.name} (${result.seconds.toFixed(1)}s)`);
      }
    }
    if (unhandled.length) {
      say(`the fake does not implement ${new Set(unhandled).size} requests the site made: ${[...new Set(unhandled)].slice(0, 8).join(", ")}`);
    }
    say(`${passed} passed, ${failed} failed; screenshots in ${outDir}`);
    return failed === 0 ? 0 : 1;
  } finally {
    // Also when the build or the site failed: the list is then empty, but present.
    fs.writeFileSync(path.join(outDir, "shots.json"), `${JSON.stringify(shots, null, 2)}\n`);
    for (const close of closers.reverse()) {
      try {
        await close();
      } catch {
        // keep closing the rest
      }
    }
  }
}

process.on("exit", killAll);
for (const signal of ["SIGINT", "SIGTERM", "SIGBREAK", "SIGHUP"]) {
  process.on(signal, () => {
    killAll();
    process.exit(130);
  });
}

let exitCode = 1;
try {
  exitCode = await run(parseArgs(process.argv.slice(2)));
} catch (error) {
  exitCode = error instanceof RunnerError ? error.exitCode : 1;
  if (!(error instanceof RunnerError)) console.error(error?.stack ?? error);
  // Last line of the output: the reason.
  console.error(`e2e: ${error?.message ?? error}`);
}
killAll();
process.exit(exitCode);
