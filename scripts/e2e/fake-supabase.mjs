// A fake Supabase for the scenario runner (scripts/e2e/run.mjs).
//
// It answers only what the site and the MCP login call: the `blogs` table over
// /rest/v1, the user, refresh and PKCE endpoints and Google sign-in over
// /auth/v1, and the OAuth server (metadata, client registration, authorize,
// the consent calls and the token exchange), and the upload to the blog-images
// bucket with its public address, and the functions of
// supabase/add_post_views.sql and supabase/add_post_likes.sql. Everything else
// is a 404 that is written to the request log, so a step can see what the site
// asked for.
//
// Nothing here is a real secret: the JWT secret is a constant, so a build that
// baked the anon key in still matches a later run of the fake (--skip-build).
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";

export const ADMIN_EMAIL = "admin@e2e.test";
export const OTHER_EMAIL = "reader@e2e.test";

const JWT_SECRET = "ttqteo-e2e-fake-only";
const TOKEN_TTL_SECONDS = 3600;
const AUTH_REQUEST_TTL_MS = 10 * 60 * 1000;

/**
 * Rows the fake holds from the first start on, and after every reset. The
 * public pages that revalidate on a timer (/blog, the home page, ...) are
 * rendered at build time, so what they show is what the fake held during the
 * build. A step that seeds a row later sees it on pages that render on demand,
 * and on /blog only after a write that refreshes the public pages.
 */
export const BASELINE_BLOGS = [
  {
    id: "b0000000-0000-4000-8000-000000000001",
    slug: "2026/12/01/e2e-baseline-post",
    title: "E2E baseline post",
    description: "A published post the fake holds from the build on.",
    content: "<h2>Baseline heading</h2><p>Baseline body text.</p>",
    is_published: true,
    type: "article",
    tags: "e2e, smoke",
    created_at: "2026-12-01T09:00:00.123456+00:00",
    updated_at: "2026-12-01T09:00:00.123456+00:00",
  },
  // The first rows below the baseline post are a small series: two chapters of
  // `system-design` in one section, and an article carrying the same tag. They
  // give the series hub, a chapter page and a series tag page something to show.
  {
    id: "b0000000-0000-4000-8000-000000000002",
    slug: "e2e-chapter-caching",
    title: "E2E chapter: caching",
    description: "The first chapter of the fake series: why a cache helps and when it hurts.",
    content:
      "<h2>Why cache</h2><p>A cache keeps a copy of an answer close to the reader.</p><h2>When it hurts</h2><p>A stale copy is worse than a slow answer.</p>",
    is_published: true,
    type: "guide",
    tags: "system-design",
    guide_section: "concepts",
    guide_order: 1,
    created_at: "2026-11-20T09:00:00.123456+00:00",
    updated_at: "2026-11-22T09:00:00.123456+00:00",
  },
  {
    id: "b0000000-0000-4000-8000-000000000003",
    slug: "e2e-chapter-queues",
    title: "E2E chapter: queues",
    description: "The second chapter of the fake series: how a queue evens out a burst.",
    content:
      "<h2>Why queue</h2><p>A queue lets the producer move on before the work is done.</p><h2>Delivery</h2><p>At least once means a consumer must be safe to repeat.</p>",
    is_published: true,
    type: "guide",
    tags: "system-design",
    guide_section: "concepts",
    guide_order: 2,
    created_at: "2026-11-21T09:00:00.123456+00:00",
    updated_at: "2026-11-21T09:00:00.123456+00:00",
  },
  {
    id: "b0000000-0000-4000-8000-000000000004",
    slug: "2026/11/25/e2e-field-note",
    title: "E2E field note",
    description: null,
    content: "<h2>Field note heading</h2><p>A note from the field, tagged with the series.</p>",
    is_published: true,
    type: "article",
    tags: "system-design",
    created_at: "2026-11-25T09:00:00.123456+00:00",
    updated_at: "2026-11-25T09:00:00.123456+00:00",
  },
  // Eighteen older articles, one a day from 2024-01-01, with no tag and no
  // description. /blog also lists the published MDX posts under contents/blogs
  // (the build reads them from disk), so the page holds the baseline post, this
  // field note, those posts and these eighteen: more than the twenty rows a page
  // takes once the newest one is featured. They are older than every other
  // post, so home's Written rows do not pick them up.
  ...Array.from({ length: 18 }, (_, i) => {
    const n = String(i + 1).padStart(2, "0");
    return {
      id: `b0000000-0000-4000-8000-${String(i + 5).padStart(12, "0")}`,
      slug: `2024/01/${n}/e2e-archive-${n}`,
      title: `E2E archive post ${n}`,
      description: null,
      content: `<p>Archive body ${n}.</p>`,
      is_published: true,
      type: "article",
      tags: null,
      created_at: `2024-01-${n}T09:00:00.123456+00:00`,
      updated_at: `2024-01-${n}T09:00:00.123456+00:00`,
    };
  }),
];

// ---------------------------------------------------------------- tokens

const b64u = (value) => Buffer.from(value).toString("base64url");

function signJwt(payload) {
  const head = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64u(JSON.stringify(payload));
  const sig = createHmac("sha256", JWT_SECRET).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}

function verifyJwt(token) {
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "malformed" };
  const expected = createHmac("sha256", JWT_SECRET).update(`${parts[0]}.${parts[1]}`).digest();
  const given = Buffer.from(parts[2], "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return { ok: false, reason: "signature" };
  }
  let payload;
  try {
    payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (typeof payload.exp === "number" && payload.exp <= Math.floor(Date.now() / 1000)) {
    return { ok: false, reason: "expired" };
  }
  return { ok: true, payload };
}

export const ANON_KEY = signJwt({
  iss: "supabase-demo",
  role: "anon",
  iat: 1_700_000_000,
  exp: 4_102_444_800,
});

const sha256Base64Url = (text) => createHash("sha256").update(text).digest("base64url");

// ------------------------------------------------------------ timestamps
// The table keeps microseconds and returns them as `2026-10-20T03:28:47.586552+00:00`.
// Values are held as microseconds since the epoch (BigInt), so a filter compares
// instants the way Postgres does, and a value that went through `Date` (which
// drops the microseconds) no longer matches.

let lastMicros = 0n;
function nowMicros() {
  const sub = BigInt(Math.floor((performance.now() % 1) * 1000));
  let t = BigInt(Date.now()) * 1000n + sub;
  if (t % 1000n === 0n) t += 1n;
  if (t <= lastMicros) t = lastMicros + 1n;
  lastMicros = t;
  return t;
}

const TS_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i;

function parseTs(text) {
  const m = TS_PATTERN.exec(String(text).trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s, frac = "", zone = "Z"] = m;
  let ms = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
  if (Number.isNaN(ms)) return null;
  if (zone.toUpperCase() !== "Z") {
    const sign = zone[0] === "-" ? -1 : 1;
    const digits = zone.slice(1).replace(":", "");
    const hours = Number(digits.slice(0, 2));
    const minutes = Number(digits.slice(2) || "0");
    ms -= sign * (hours * 60 + minutes) * 60_000;
  }
  return BigInt(ms) * 1000n + BigInt(frac.padEnd(6, "0"));
}

function formatTs(micros) {
  const ms = Number(micros / 1000n);
  const base = new Date(ms).toISOString().slice(0, 19);
  const frac = (String(ms % 1000).padStart(3, "0") + String(micros % 1000n).padStart(3, "0")).replace(
    /0+$/,
    "",
  );
  return `${base}${frac ? `.${frac}` : ""}+00:00`;
}

// ----------------------------------------------------------- blogs table

const BLOG_COLUMNS = [
  "id",
  "slug",
  "title",
  "description",
  "content",
  "is_published",
  "created_at",
  "updated_at",
  "deleted_at",
  "author_id",
  "type",
  "format",
  "tags",
  "guide_section",
  "guide_order",
];
const TS_COLUMNS = new Set(["created_at", "updated_at", "deleted_at"]);
const BOOL_COLUMNS = new Set(["is_published"]);
const NUM_COLUMNS = new Set(["guide_order"]);
const REQUIRED_COLUMNS = ["slug", "title"];

class PgError extends Error {
  constructor(status, code, message, details = null, hint = null) {
    super(message);
    this.status = status;
    this.pg = { code, details, hint, message };
  }
}

function toStored(column, value) {
  if (value === null || value === undefined) return null;
  if (TS_COLUMNS.has(column)) {
    if (typeof value === "bigint") return value;
    const micros = parseTs(value);
    if (micros === null) {
      throw new PgError(400, "22007", `invalid input syntax for type timestamp with time zone: "${value}"`);
    }
    return micros;
  }
  if (BOOL_COLUMNS.has(column)) {
    if (typeof value !== "boolean") {
      throw new PgError(400, "22P02", `invalid input syntax for type boolean: "${value}"`);
    }
    return value;
  }
  if (NUM_COLUMNS.has(column)) {
    const n = Number(value);
    if (!Number.isFinite(n)) {
      throw new PgError(400, "22P02", `invalid input syntax for type numeric: "${value}"`);
    }
    return n;
  }
  return value;
}

function materializeBlog(partial = {}) {
  const now = nowMicros();
  const id = partial.id ?? randomUUID();
  const row = {
    id,
    slug: partial.slug ?? `e2e-${String(id).slice(0, 8)}`,
    title: partial.title ?? "Seeded post",
    description: null,
    content: null,
    is_published: false,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    author_id: null,
    type: "article",
    format: "normal",
    tags: null,
    guide_section: null,
    guide_order: null,
  };
  for (const [column, value] of Object.entries(partial)) {
    if (!BLOG_COLUMNS.includes(column)) throw new Error(`fake: blogs has no column "${column}"`);
    row[column] = toStored(column, value);
  }
  if (partial.created_at !== undefined && partial.updated_at === undefined) {
    row.updated_at = row.created_at;
  }
  return row;
}

function blogOut(row) {
  const out = {};
  for (const column of BLOG_COLUMNS) {
    const value = row[column];
    out[column] = TS_COLUMNS.has(column) && value !== null ? formatTs(value) : value;
  }
  return out;
}

/** Splits `a,b,c` at the commas that sit outside quotes and parentheses. */
function splitTop(text) {
  const parts = [];
  let depth = 0;
  let quote = false;
  let current = "";
  for (const ch of text) {
    if (ch === '"') quote = !quote;
    if (!quote) {
      if (ch === "(") depth += 1;
      if (ch === ")") depth -= 1;
      if (ch === "," && depth === 0) {
        parts.push(current);
        current = "";
        continue;
      }
    }
    current += ch;
  }
  if (current !== "") parts.push(current);
  return parts;
}

const unquote = (text) => (/^".*"$/.test(text) ? text.slice(1, -1).replace(/\\(["\\])/g, "$1") : text);

function parseSelect(spec) {
  const text = spec ?? "*";
  if (text.includes("(")) {
    throw new PgError(400, "PGRST100", "the fake does not support embedded resources", text);
  }
  const columns = [];
  for (const raw of splitTop(text)) {
    const part = raw.trim();
    if (!part) continue;
    if (part === "*") {
      columns.push(...BLOG_COLUMNS.map((c) => ({ column: c, as: c })));
      continue;
    }
    const [alias, name] = part.includes(":") ? part.split(":") : [part, part];
    if (!BLOG_COLUMNS.includes(name)) {
      throw new PgError(400, "42703", `column blogs.${name} does not exist`);
    }
    columns.push({ column: name, as: alias });
  }
  return columns;
}

function project(row, select) {
  const full = blogOut(row);
  const out = {};
  for (const { column, as } of select) out[as] = full[column];
  return out;
}

const RESERVED_PARAMS = new Set(["select", "order", "limit", "offset", "columns", "on_conflict"]);

function coerceFilterValue(column, raw) {
  if (TS_COLUMNS.has(column)) {
    const micros = parseTs(raw);
    if (micros === null) {
      throw new PgError(400, "22007", `invalid input syntax for type timestamp with time zone: "${raw}"`);
    }
    return micros;
  }
  if (BOOL_COLUMNS.has(column)) return raw === "true";
  if (NUM_COLUMNS.has(column)) return Number(raw);
  return raw;
}

function likeRegex(pattern, flags) {
  const source = pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/[%*]/g, ".*")
    .replace(/_/g, ".");
  return new RegExp(`^${source}$`, `s${flags}`);
}

function parseFilters(params) {
  const filters = [];
  for (const [key, value] of params) {
    if (RESERVED_PARAMS.has(key)) continue;
    if (key === "or" || key === "and") {
      throw new PgError(400, "PGRST100", `the fake does not support the "${key}" filter`);
    }
    if (!BLOG_COLUMNS.includes(key)) {
      throw new PgError(400, "42703", `column blogs.${key} does not exist`);
    }
    let rest = value;
    let negate = false;
    if (rest.startsWith("not.")) {
      negate = true;
      rest = rest.slice(4);
    }
    const dot = rest.indexOf(".");
    if (dot < 0) throw new PgError(400, "PGRST100", `bad filter on ${key}: ${value}`);
    const op = rest.slice(0, dot);
    const arg = rest.slice(dot + 1);
    filters.push({ column: key, negate, ...buildPredicate(key, op, arg) });
  }
  return filters;
}

function buildPredicate(column, op, arg) {
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const simple = {
    eq: (v, t) => cmp(v, t) === 0,
    neq: (v, t) => cmp(v, t) !== 0,
    gt: (v, t) => cmp(v, t) > 0,
    gte: (v, t) => cmp(v, t) >= 0,
    lt: (v, t) => cmp(v, t) < 0,
    lte: (v, t) => cmp(v, t) <= 0,
  };
  if (op in simple) {
    const target = coerceFilterValue(column, arg);
    // SQL: a comparison with NULL is unknown, which a WHERE treats as false,
    // and NOT of unknown is still unknown.
    return { unknownOnNull: true, test: (v) => simple[op](v, target) };
  }
  if (op === "is") {
    const wanted = { null: null, true: true, false: false }[arg];
    if (wanted === undefined) throw new PgError(400, "PGRST100", `bad is.${arg}`);
    return { unknownOnNull: false, test: (v) => (v ?? null) === wanted };
  }
  if (op === "in") {
    const inner = arg.replace(/^\(/, "").replace(/\)$/, "");
    const targets = splitTop(inner).map((item) => coerceFilterValue(column, unquote(item.trim())));
    return { unknownOnNull: true, test: (v) => targets.some((t) => cmp(v, t) === 0) };
  }
  if (op === "like" || op === "ilike") {
    const regex = likeRegex(arg, op === "ilike" ? "i" : "");
    return { unknownOnNull: true, test: (v) => regex.test(String(v)) };
  }
  throw new PgError(400, "PGRST100", `the fake does not support the "${op}" operator`);
}

function rowMatches(row, filters) {
  return filters.every((f) => {
    const value = row[f.column];
    if (f.unknownOnNull && (value === null || value === undefined)) return false;
    const result = f.test(value);
    return f.negate ? !result : result;
  });
}

function sortRows(rows, spec) {
  if (!spec) return rows;
  const keys = splitTop(spec).map((part) => {
    const [column, ...mods] = part.trim().split(".");
    if (!BLOG_COLUMNS.includes(column)) throw new PgError(400, "42703", `column blogs.${column} does not exist`);
    const desc = mods.includes("desc");
    const nullsFirst = mods.includes("nullsfirst") ? true : mods.includes("nullslast") ? false : desc;
    return { column, desc, nullsFirst };
  });
  return [...rows].sort((a, b) => {
    for (const { column, desc, nullsFirst } of keys) {
      const x = a[column];
      const y = b[column];
      if (x === y) continue;
      if (x === null || x === undefined) return nullsFirst ? -1 : 1;
      if (y === null || y === undefined) return nullsFirst ? 1 : -1;
      const order = x < y ? -1 : 1;
      return desc ? -order : order;
    }
    return 0;
  });
}

// ------------------------------------------------------------- the server

const REDACTED_KEYS = new Set([
  "access_token",
  "refresh_token",
  "code_verifier",
  "code",
  "auth_code",
  "client_secret",
  "password",
]);

function redact(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return body;
  const out = {};
  for (const [key, value] of Object.entries(body)) out[key] = REDACTED_KEYS.has(key) ? "[redacted]" : value;
  return out;
}

const makeUser = (id, email, name, appMetadata = {}) => ({
  id,
  email,
  app_metadata: { provider: "google", providers: ["google"], ...appMetadata },
  user_metadata: { email, full_name: name, email_verified: true, iss: "https://accounts.google.com" },
  created_at: "2026-01-01T00:00:00+00:00",
});

const USER_TEMPLATES = {
  admin: makeUser("a0000000-0000-4000-8000-000000000001", ADMIN_EMAIL, "E2E Admin", { admin: true }),
  other: makeUser("a0000000-0000-4000-8000-000000000002", OTHER_EMAIL, "E2E Reader"),
};

/**
 * @param {{ port?: number, siteUrl?: string }} [options] `port` 0 picks a free
 *   one; `siteUrl` is where the site answers, which the OAuth server sends the
 *   browser to (it can be set later with `setSiteUrl`).
 */
export async function startFakeSupabase(options = {}) {
  const users = structuredClone(USER_TEMPLATES);
  let siteUrl = options.siteUrl ?? null;
  let baseUrl = "";
  let state = freshState();

  function freshState() {
    return {
      blogs: BASELINE_BLOGS.map(materializeBlog),
      clients: new Map(),
      oauthRequests: new Map(),
      grants: new Set(),
      oauthCodes: new Map(),
      googleCodes: new Map(),
      refreshTokens: new Map(),
      log: [],
      unhandled: [],
      uploads: new Map(),
      failUpload: false,
      postViews: [],
      postLikes: [],
      googleUser: "admin",
      counter: 0,
    };
  }

  const siteOrigin = () => (siteUrl ? new URL(siteUrl).origin : null);

  // ---- sessions and tokens

  function userJson(user) {
    return {
      id: user.id,
      aud: "authenticated",
      role: "authenticated",
      email: user.email,
      email_confirmed_at: user.created_at,
      phone: "",
      confirmed_at: user.created_at,
      last_sign_in_at: user.created_at,
      app_metadata: user.app_metadata,
      user_metadata: user.user_metadata,
      identities: [],
      created_at: user.created_at,
      updated_at: user.created_at,
      is_anonymous: false,
    };
  }

  /**
   * A signed-in session for `user`. `appMetadata` replaces what goes into the
   * token only (the user row keeps its own), `expiresIn` may be negative for an
   * expired token, `clientId` marks a token that an OAuth client got.
   */
  function issueSession(user, opts = {}) {
    const iat = Math.floor(Date.now() / 1000);
    const expiresIn = opts.expiresIn ?? TOKEN_TTL_SECONDS;
    const sessionId = randomUUID();
    const payload = {
      iss: `${baseUrl}/auth/v1`,
      aud: "authenticated",
      exp: iat + expiresIn,
      iat,
      sub: user.id,
      email: user.email,
      phone: "",
      app_metadata: opts.appMetadata ?? user.app_metadata,
      user_metadata: user.user_metadata,
      role: "authenticated",
      aal: "aal1",
      amr: [{ method: "oauth", timestamp: iat }],
      session_id: sessionId,
      is_anonymous: false,
      ...(opts.clientId ? { client_id: opts.clientId } : {}),
    };
    const refreshToken = randomBytes(9).toString("base64url");
    state.refreshTokens.set(refreshToken, {
      userId: user.id,
      sessionId,
      clientId: opts.clientId ?? null,
      appMetadata: opts.appMetadata,
    });
    return {
      access_token: signJwt(payload),
      token_type: "bearer",
      expires_in: expiresIn,
      expires_at: iat + expiresIn,
      refresh_token: refreshToken,
      user: userJson(user),
    };
  }

  const userById = (id) => Object.values(users).find((u) => u.id === id) ?? null;

  /** Who a request is, from its Authorization header. */
  function principalOf(req) {
    const header = req.headers.authorization;
    if (!header) return { kind: "none" };
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match) return { kind: "invalid", reason: "malformed" };
    const verified = verifyJwt(match[1]);
    if (!verified.ok) return { kind: "invalid", reason: verified.reason };
    const p = verified.payload;
    if (p.role === "anon") return { kind: "anon" };
    return {
      kind: "user",
      sub: p.sub,
      email: p.email,
      admin: p.app_metadata?.admin === true,
      clientId: p.client_id ?? null,
    };
  }

  function apiKeyOk(req) {
    const key = req.headers.apikey;
    if (!key) return false;
    const verified = verifyJwt(String(key));
    return verified.ok && (verified.payload.role === "anon" || verified.payload.role === "service_role");
  }

  // ---- responses

  const CORS = {
    "access-control-allow-origin": "*",
    "access-control-expose-headers": "Content-Range, Content-Type",
  };

  function send(res, status, body, headers = {}) {
    const isJson = body !== undefined && typeof body !== "string";
    const text = body === undefined ? "" : isJson ? JSON.stringify(body) : body;
    res.writeHead(status, {
      ...CORS,
      "cache-control": "no-store",
      ...(text ? { "content-type": isJson ? "application/json; charset=utf-8" : "text/plain; charset=utf-8" } : {}),
      ...headers,
    });
    res.end(text);
  }

  const sendPgError = (res, error) => send(res, error.status, error.pg);
  const authError = (res, status, errorCode, msg) => send(res, status, { code: status, error_code: errorCode, msg });
  const oauthError = (res, status, error, description) =>
    send(res, status, { error, error_description: description });

  function authFailure(res, principal, { needUser = true } = {}) {
    if (principal.kind === "none") {
      authError(res, 401, "no_authorization", "This endpoint requires a Bearer token");
      return true;
    }
    if (principal.kind === "invalid") {
      authError(res, 403, "bad_jwt", `invalid JWT: ${principal.reason}`);
      return true;
    }
    if (needUser && principal.kind !== "user") {
      authError(res, 401, "bad_jwt", "invalid claim: missing sub claim");
      return true;
    }
    return false;
  }

  // ---- /rest/v1

  const canSee = (principal, row) => (principal.kind === "user" && principal.admin) || row.is_published === true;
  const canWrite = (principal) => principal.kind === "user" && principal.admin;

  /** The functions of supabase/add_post_views.sql and add_post_likes.sql, over /rest/v1/rpc. */
  function handleRpc(req, res, name, body, principal) {
    const known =
      state.blogs.some((r) => r.slug === body.post_slug && r.is_published) ||
      state.postViews.some((v) => v.slug === body.post_slug);
    const day = (at) => new Date(Date.parse(at) + 7 * 3_600_000).toISOString().slice(0, 10);
    if (req.method === "POST" && name === "record_post_view") {
      if (known) {
        const hour = new Date(Math.floor(Date.now() / 3_600_000) * 3_600_000).toISOString();
        state.postViews.push({ slug: body.post_slug, hour, source: body.view_source, views: 1 });
      }
      return send(res, 200, known);
    }
    if (req.method === "POST" && name === "set_post_like") {
      const at = state.postLikes.findIndex((l) => l.slug === body.post_slug && l.id === body.like_id);
      if (!body.liked) {
        if (at !== -1) state.postLikes.splice(at, 1);
        return send(res, 200, true);
      }
      if (known && at === -1) {
        state.postLikes.push({ slug: body.post_slug, id: body.like_id, liked_at: new Date().toISOString() });
      }
      return send(res, 200, known);
    }
    if (req.method === "POST" && name === "post_like_report") {
      if (principal.kind !== "user") {
        return sendPgError(res, new PgError(401, "42501", `permission denied for function ${name}`));
      }
      const rows = principal.admin ? state.postLikes : [];
      return send(res, 200, {
        days: rows
          .filter((l) => Date.parse(l.liked_at) > 0)
          .map((l) => ({ day: day(l.liked_at), slug: l.slug, likes: 1 })),
        totals: rows.map((l) => ({ slug: l.slug, likes: 1 })),
      });
    }
    if (req.method === "POST" && name === "post_view_report") {
      if (principal.kind !== "user") {
        return sendPgError(res, new PgError(401, "42501", `permission denied for function ${name}`));
      }
      const rows = principal.admin ? state.postViews : [];
      const totals = new Map();
      for (const v of rows) totals.set(v.slug, (totals.get(v.slug) ?? 0) + v.views);
      // The days and hours are not added up: the page does that itself.
      return send(res, 200, {
        days: rows
          .filter((v) => Date.parse(v.hour) > 0)
          .map((v) => ({ day: day(v.hour), slug: v.slug, source: v.source, views: v.views })),
        hours: rows
          .filter((v) => Date.parse(v.hour) > Date.now() - 48 * 3_600_000)
          .map((v) => ({ hour: v.hour, slug: v.slug, views: v.views })),
        // One row per post, as in the SQL: the post list takes them as they are.
        totals: [...totals].map(([slug, views]) => ({ slug, views })),
      });
    }
    return sendPgError(
      res,
      new PgError(404, "PGRST202", `Could not find the function public.${name} in the schema cache`),
    );
  }

  function handleRest(req, res, url, body, principal) {
    const table = decodeURIComponent(url.pathname.slice("/rest/v1/".length));
    if (principal.kind === "invalid") {
      const expired = principal.reason === "expired";
      return send(res, 401, {
        code: "PGRST301",
        details: null,
        hint: null,
        message: expired ? "JWT expired" : "JWSError JWSInvalidSignature",
      });
    }
    if (table.startsWith("rpc/")) return handleRpc(req, res, table.slice("rpc/".length), body, principal);
    const accept = String(req.headers.accept ?? "");
    const wantsObject = accept.includes("application/vnd.pgrst.object+json");
    const prefer = String(req.headers.prefer ?? "");
    const representation = /return=representation/.test(prefer);
    const wantsCount = /count=(exact|planned|estimated)/.test(prefer);

    if (table !== "blogs") {
      if (req.method === "GET" || req.method === "HEAD") {
        if (wantsObject) {
          return sendPgError(
            res,
            new PgError(406, "PGRST116", "Cannot coerce the result to a single JSON object", "The result contains 0 rows"),
          );
        }
        return send(res, 200, req.method === "HEAD" ? undefined : [], wantsCount ? { "content-range": "*/0" } : {});
      }
      return sendPgError(
        res,
        new PgError(404, "PGRST205", `Could not find the table 'public.${table}' in the schema cache`),
      );
    }

    const params = url.searchParams;
    const select = parseSelect(params.get("select"));
    const single = (rows) => {
      if (rows.length !== 1) {
        throw new PgError(
          406,
          "PGRST116",
          "Cannot coerce the result to a single JSON object",
          `The result contains ${rows.length} rows`,
        );
      }
    };

    if (req.method === "GET" || req.method === "HEAD") {
      const filters = parseFilters(params);
      const visible = sortRows(
        state.blogs.filter((r) => canSee(principal, r) && rowMatches(r, filters)),
        params.get("order"),
      );
      const total = visible.length;
      const offset = Number(params.get("offset") ?? 0);
      const limit = params.has("limit") ? Number(params.get("limit")) : Infinity;
      const page = visible.slice(offset, offset + limit);
      if (wantsObject) single(page);
      const headers = wantsCount
        ? { "content-range": page.length ? `${offset}-${offset + page.length - 1}/${total}` : `*/${total}` }
        : {};
      const out = page.map((r) => project(r, select));
      return send(res, 200, req.method === "HEAD" ? undefined : wantsObject ? out[0] : out, headers);
    }

    if (req.method === "POST") {
      if (!canWrite(principal)) {
        return sendPgError(
          res,
          new PgError(403, "42501", 'new row violates row-level security policy for table "blogs"'),
        );
      }
      const items = Array.isArray(body) ? body : [body];
      const created = [];
      for (const item of items) {
        if (!item || typeof item !== "object") throw new PgError(400, "PGRST102", "All object keys must match");
        for (const key of Object.keys(item)) {
          if (!BLOG_COLUMNS.includes(key)) {
            throw new PgError(400, "PGRST204", `Could not find the '${key}' column of 'blogs' in the schema cache`);
          }
        }
        for (const required of REQUIRED_COLUMNS) {
          if (item[required] === undefined || item[required] === null) {
            throw new PgError(
              400,
              "23502",
              `null value in column "${required}" of relation "blogs" violates not-null constraint`,
            );
          }
        }
        const row = materializeBlog(item);
        const taken = [...state.blogs, ...created].some((r) => r.slug === row.slug);
        if (taken) {
          throw new PgError(
            409,
            "23505",
            'duplicate key value violates unique constraint "blogs_slug_key"',
            `Key (slug)=(${row.slug}) already exists.`,
          );
        }
        created.push(row);
      }
      if (wantsObject) single(created);
      state.blogs.push(...created);
      if (!representation) return send(res, 201);
      const out = created.map((r) => project(r, select));
      return send(res, 201, wantsObject ? out[0] : out);
    }

    if (req.method === "PATCH" || req.method === "DELETE") {
      const filters = parseFilters(params);
      // An update or delete the policy does not allow finds no rows to touch,
      // and says nothing: this is the "hidden update changes zero rows" case.
      const targets = canWrite(principal)
        ? state.blogs.filter((r) => canSee(principal, r) && rowMatches(r, filters))
        : [];
      if (wantsObject) single(targets);
      if (req.method === "PATCH") {
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          throw new PgError(400, "PGRST102", "Empty or invalid json");
        }
        const patch = {};
        for (const [key, value] of Object.entries(body)) {
          if (!BLOG_COLUMNS.includes(key)) {
            throw new PgError(400, "PGRST204", `Could not find the '${key}' column of 'blogs' in the schema cache`);
          }
          if (REQUIRED_COLUMNS.includes(key) && value === null) {
            throw new PgError(
              400,
              "23502",
              `null value in column "${key}" of relation "blogs" violates not-null constraint`,
            );
          }
          patch[key] = toStored(key, value);
        }
        // A unique constraint is checked on the rows an UPDATE changes. A write that
        // matches none (a stale `updated_at`, a policy that hides the row) changes
        // nothing, so it cannot clash with the row that holds the slug.
        if (patch.slug !== undefined && targets.length > 0) {
          const clash = state.blogs.some((r) => r.slug === patch.slug && !targets.includes(r));
          if (clash || targets.length > 1) {
            throw new PgError(
              409,
              "23505",
              'duplicate key value violates unique constraint "blogs_slug_key"',
              `Key (slug)=(${patch.slug}) already exists.`,
            );
          }
        }
        for (const row of targets) Object.assign(row, patch);
      } else {
        state.blogs = state.blogs.filter((r) => !targets.includes(r));
      }
      if (!representation) return send(res, 204);
      const out = targets.map((r) => project(r, select));
      return send(res, 200, wantsObject ? out[0] : out);
    }

    return sendPgError(res, new PgError(405, "PGRST117", `Unsupported HTTP method: ${req.method}`));
  }

  // ---- /auth/v1

  function handleToken(res, url, body) {
    const grant = url.searchParams.get("grant_type");
    if (grant === "refresh_token") {
      const entry = state.refreshTokens.get(String(body?.refresh_token ?? ""));
      const user = entry && userById(entry.userId);
      if (!user) {
        return authError(res, 400, "refresh_token_not_found", "Invalid Refresh Token: Refresh Token Not Found");
      }
      // The old refresh token stays valid: a refresh that two requests make at
      // once must not log the second one out.
      return send(res, 200, issueSession(user, { clientId: entry.clientId, appMetadata: entry.appMetadata }));
    }
    if (grant === "pkce") {
      const flow = state.googleCodes.get(String(body?.auth_code ?? ""));
      if (!flow || flow.expires < Date.now()) {
        return authError(res, 404, "flow_state_not_found", "invalid flow state, no valid flow state found");
      }
      state.googleCodes.delete(String(body.auth_code));
      const verifier = String(body?.code_verifier ?? "");
      const matches =
        flow.method === "plain" ? verifier === flow.challenge : sha256Base64Url(verifier) === flow.challenge;
      if (!matches) {
        return authError(res, 400, "bad_code_verifier", "code challenge does not match previously saved code verifier");
      }
      return send(res, 200, issueSession(userById(flow.userId)));
    }
    return authError(res, 400, "validation_failed", `unsupported grant_type: ${grant}`);
  }

  function handleGoogleAuthorize(res, url) {
    const params = url.searchParams;
    if (params.get("provider") !== "google") {
      return authError(res, 400, "validation_failed", "Unsupported provider: only google is faked");
    }
    const challenge = params.get("code_challenge");
    if (!challenge) {
      return authError(res, 400, "validation_failed", "the fake only supports the PKCE flow");
    }
    if (!siteUrl) return authError(res, 500, "unexpected_failure", "the fake does not know the site address yet");
    // The real server sends the browser to Google and back. Here it skips Google
    // and comes straight back, as the user the scenario picked. Like the real
    // one it only returns to an address on the site.
    let target = params.get("redirect_to");
    if (!target || new URL(target, siteUrl).origin !== siteOrigin()) target = siteUrl;
    const code = randomBytes(12).toString("base64url");
    state.googleCodes.set(code, {
      userId: users[state.googleUser].id,
      challenge,
      method: (params.get("code_challenge_method") ?? "s256").toLowerCase(),
      expires: Date.now() + 5 * 60_000,
    });
    const back = new URL(target, siteUrl);
    back.searchParams.set("code", code);
    send(res, 302, undefined, { location: back.toString() });
  }

  // ---- the OAuth server

  function metadata() {
    const issuer = `${baseUrl}/auth/v1`;
    return {
      issuer,
      authorization_endpoint: `${issuer}/oauth/authorize`,
      token_endpoint: `${issuer}/oauth/token`,
      jwks_uri: `${issuer}/.well-known/jwks.json`,
      registration_endpoint: `${issuer}/oauth/clients/register`,
      scopes_supported: ["openid", "profile", "email", "phone"],
      response_types_supported: ["code"],
      response_modes_supported: ["query"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post", "none"],
      code_challenge_methods_supported: ["S256", "plain"],
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["HS256"],
    };
  }

  function registerClient(input = {}) {
    const redirectUris = input.redirect_uris ?? input.redirectUris;
    if (!Array.isArray(redirectUris) || redirectUris.length === 0) {
      throw Object.assign(new Error("redirect_uris must be a non-empty list"), { oauth: "invalid_redirect_uri" });
    }
    const method = input.token_endpoint_auth_method ?? "client_secret_basic";
    const client = {
      client_id: randomUUID(),
      client_name: input.client_name ?? input.clientName ?? "Unnamed client",
      redirect_uris: redirectUris,
      grant_types: input.grant_types ?? ["authorization_code", "refresh_token"],
      response_types: input.response_types ?? ["code"],
      token_endpoint_auth_method: method,
      scope: input.scope,
      client_uri: input.client_uri ?? "",
      logo_uri: input.logo_uri ?? "",
      client_id_issued_at: Math.floor(Date.now() / 1000),
      ...(method === "none" ? {} : { client_secret: randomBytes(16).toString("base64url") }),
    };
    state.clients.set(client.client_id, client);
    return client;
  }

  // What the registration endpoint answers. A client that gave no `client_uri`
  // or `logo_uri` has the fields left out: an empty text is not an address, and
  // the MCP client refuses the whole answer for one. The stored client keeps
  // the empty texts, which the consent details return as `uri` and `logo_uri`.
  function publicClient(client) {
    const { client_secret: secret, client_uri: clientUri, logo_uri: logoUri, ...rest } = client;
    const shown = {
      ...rest,
      ...(clientUri ? { client_uri: clientUri } : {}),
      ...(logoUri ? { logo_uri: logoUri } : {}),
    };
    return secret ? { ...shown, client_secret: secret, client_secret_expires_at: 0 } : shown;
  }

  function createAuthorization({ clientId, redirectUri, state: oauthState, scope, challenge, method, resource }) {
    const id = randomUUID();
    const request = {
      id,
      client_id: clientId,
      redirect_uri: redirectUri,
      state: oauthState ?? null,
      scope: scope ?? "email",
      code_challenge: challenge ?? null,
      code_challenge_method: method ?? "S256",
      resource: resource ?? null,
      created_at: Date.now(),
      expires_at: Date.now() + AUTH_REQUEST_TTL_MS,
      status: "pending",
      user_id: null,
      code: null,
    };
    state.oauthRequests.set(id, request);
    return request;
  }

  function handleOAuthAuthorize(res, url) {
    const q = url.searchParams;
    const client = state.clients.get(q.get("client_id") ?? "");
    if (!client) return oauthError(res, 400, "invalid_client", "unknown client_id");
    const redirectUri = q.get("redirect_uri");
    if (!redirectUri || !client.redirect_uris.includes(redirectUri)) {
      return oauthError(res, 400, "invalid_request", "redirect_uri is not registered for this client");
    }
    const fail = (error, description) => {
      const back = new URL(redirectUri);
      back.searchParams.set("error", error);
      back.searchParams.set("error_description", description);
      if (q.get("state")) back.searchParams.set("state", q.get("state"));
      send(res, 302, undefined, { location: back.toString() });
    };
    if (q.get("response_type") !== "code") return fail("unsupported_response_type", "response_type must be code");
    if (!q.get("code_challenge")) return fail("invalid_request", "code_challenge is required");
    if (!siteUrl) return oauthError(res, 500, "server_error", "the fake does not know the site address yet");
    const request = createAuthorization({
      clientId: client.client_id,
      redirectUri,
      state: q.get("state"),
      scope: q.get("scope"),
      challenge: q.get("code_challenge"),
      method: q.get("code_challenge_method"),
      resource: q.get("resource"),
    });
    const consent = new URL("/oauth/consent", siteUrl);
    consent.searchParams.set("authorization_id", request.id);
    send(res, 302, undefined, { location: consent.toString() });
  }

  /** What Supabase does with the Origin header on the consent calls: an unknown one is refused, none is fine. */
  function originRefused(req, res) {
    const origin = req.headers.origin;
    if (origin && origin !== siteOrigin()) {
      authError(res, 403, "origin_not_allowed", "origin not allowed");
      return true;
    }
    return false;
  }

  function approveNow(request, user) {
    request.status = "approved";
    request.user_id = user.id;
    request.code = randomBytes(16).toString("base64url");
    state.oauthCodes.set(request.code, request.id);
    state.grants.add(`${user.id}:${request.client_id}`);
    const back = new URL(request.redirect_uri);
    back.searchParams.set("code", request.code);
    if (request.state) back.searchParams.set("state", request.state);
    return back.toString();
  }

  /** Looks up a request for a signed-in caller, or answers with the error. */
  function loadAuthorization(res, id, principal) {
    const request = state.oauthRequests.get(id);
    if (!request) {
      authError(res, 404, "oauth_authorization_not_found", "Authorization request not found");
      return null;
    }
    if (request.status === "pending" && request.expires_at <= Date.now()) request.status = "expired";
    if (request.status === "expired") {
      authError(res, 400, "oauth_authorization_expired", "Authorization request has expired");
      return null;
    }
    if (request.status !== "pending") {
      authError(res, 400, "oauth_authorization_used", "Authorization request has already been used");
      return null;
    }
    // A request that one user has read is theirs: nobody else can read or decide it.
    if (request.user_id && request.user_id !== principal.sub) {
      authError(res, 404, "oauth_authorization_not_found", "Authorization request not found");
      return null;
    }
    return request;
  }

  function handleAuthorizationDetails(req, res, id, principal) {
    if (originRefused(req, res) || authFailure(res, principal)) return;
    const request = loadAuthorization(res, id, principal);
    if (!request) return;
    const user = userById(principal.sub);
    if (!user) return authError(res, 401, "user_not_found", "User from sub claim in JWT does not exist");
    request.user_id = user.id;
    const client = state.clients.get(request.client_id);
    // An app this user already allowed is approved by the read itself.
    if (state.grants.has(`${user.id}:${request.client_id}`)) {
      return send(res, 200, { redirect_url: approveNow(request, user) });
    }
    send(res, 200, {
      authorization_id: request.id,
      redirect_uri: request.redirect_uri,
      client: { id: client.client_id, name: client.client_name, uri: client.client_uri, logo_uri: client.logo_uri },
      user: { id: user.id, email: user.email },
      scope: request.scope,
    });
  }

  function handleConsent(req, res, id, principal, body) {
    if (originRefused(req, res) || authFailure(res, principal)) return;
    const action = body?.action;
    if (action !== "approve" && action !== "deny") {
      return authError(res, 400, "validation_failed", "action must be approve or deny");
    }
    const request = loadAuthorization(res, id, principal);
    if (!request) return;
    const user = userById(principal.sub);
    if (!user) return authError(res, 401, "user_not_found", "User from sub claim in JWT does not exist");
    request.user_id = user.id;
    if (action === "approve") return send(res, 200, { redirect_url: approveNow(request, user) });
    request.status = "denied";
    const back = new URL(request.redirect_uri);
    back.searchParams.set("error", "access_denied");
    back.searchParams.set("error_description", "The user denied the request");
    if (request.state) back.searchParams.set("state", request.state);
    send(res, 200, { redirect_url: back.toString() });
  }

  function handleOAuthToken(req, res, body) {
    let clientId = body?.client_id;
    let clientSecret = body?.client_secret;
    const basic = /^Basic\s+(.+)$/i.exec(req.headers.authorization ?? "");
    if (basic) {
      const [id, secret] = Buffer.from(basic[1], "base64").toString("utf8").split(":");
      clientId = decodeURIComponent(id);
      clientSecret = secret === undefined ? undefined : decodeURIComponent(secret);
    }
    const client = state.clients.get(clientId ?? "");
    if (!client) return oauthError(res, 401, "invalid_client", "unknown client");
    if (client.token_endpoint_auth_method !== "none" && clientSecret !== client.client_secret) {
      return oauthError(res, 401, "invalid_client", "bad client secret");
    }
    const tokens = (user, request, extra = {}) => {
      const session = issueSession(user, { clientId: client.client_id });
      return {
        access_token: session.access_token,
        token_type: "bearer",
        expires_in: session.expires_in,
        refresh_token: session.refresh_token,
        scope: request?.scope ?? extra.scope,
      };
    };
    if (body?.grant_type === "authorization_code") {
      const requestId = state.oauthCodes.get(String(body.code ?? ""));
      const request = requestId && state.oauthRequests.get(requestId);
      if (!request || request.status !== "approved" || request.client_id !== client.client_id) {
        return oauthError(res, 400, "invalid_grant", "the code is not valid");
      }
      state.oauthCodes.delete(request.code);
      request.status = "used";
      if (body.redirect_uri !== request.redirect_uri) {
        return oauthError(res, 400, "invalid_grant", "redirect_uri does not match the request");
      }
      const verifier = String(body.code_verifier ?? "");
      const pkceOk =
        request.code_challenge_method?.toLowerCase() === "plain"
          ? verifier === request.code_challenge
          : sha256Base64Url(verifier) === request.code_challenge;
      if (!request.code_challenge || !pkceOk) return oauthError(res, 400, "invalid_grant", "PKCE verification failed");
      return send(res, 200, tokens(userById(request.user_id), request));
    }
    if (body?.grant_type === "refresh_token") {
      const entry = state.refreshTokens.get(String(body.refresh_token ?? ""));
      const user = entry && userById(entry.userId);
      if (!user || entry.clientId !== client.client_id) {
        return oauthError(res, 400, "invalid_grant", "the refresh token is not valid");
      }
      return send(res, 200, tokens(user, null, { scope: "email" }));
    }
    return oauthError(res, 400, "unsupported_grant_type", "grant_type must be authorization_code or refresh_token");
  }

  function handleAuth(req, res, url, body, principal) {
    const path = url.pathname.slice("/auth/v1".length);
    const method = req.method;

    // Open endpoints: no API key needed.
    if (path === "/authorize" && method === "GET") return handleGoogleAuthorize(res, url);
    if (path === "/.well-known/jwks.json") return send(res, 200, { keys: [] });
    if (path === "/.well-known/oauth-authorization-server" || path === "/.well-known/openid-configuration") {
      return send(res, 200, metadata());
    }
    if (path === "/oauth/authorize" && method === "GET") return handleOAuthAuthorize(res, url);
    if (path === "/oauth/token" && method === "POST") return handleOAuthToken(req, res, body);
    if (path === "/oauth/clients/register" && method === "POST") {
      try {
        return send(res, 201, publicClient(registerClient(body)));
      } catch (error) {
        return oauthError(res, 400, error.oauth ?? "invalid_client_metadata", error.message);
      }
    }

    if (!apiKeyOk(req)) return send(res, 401, { message: "Invalid API key", hint: "Send the anon key in the apikey header." });

    if (path === "/user" && method === "GET") {
      if (authFailure(res, principal)) return;
      const user = userById(principal.sub);
      if (!user) return authError(res, 403, "user_not_found", "User from sub claim in JWT does not exist");
      return send(res, 200, userJson(user));
    }
    if (path === "/token" && method === "POST") return handleToken(res, url, body);
    if (path === "/logout" && method === "POST") return send(res, 204);

    const authorization = /^\/oauth\/authorizations\/([^/]+)(\/consent)?$/.exec(path);
    if (authorization) {
      const id = decodeURIComponent(authorization[1]);
      if (!authorization[2] && method === "GET") return handleAuthorizationDetails(req, res, id, principal);
      if (authorization[2] && method === "POST") return handleConsent(req, res, id, principal, body);
    }
    return notFound(req, res, url);
  }

  // ---- /storage/v1, the blog-images bucket

  const UPLOAD_PATH = "/storage/v1/object/blog-images/";
  const PUBLIC_PATH = "/storage/v1/object/public/blog-images/";

  async function handleUpload(req, res, url, raw, principal) {
    if (principal.kind !== "user") {
      return send(res, 403, { statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" });
    }
    if (state.failUpload) {
      state.failUpload = false;
      return send(res, 500, { statusCode: "500", error: "Internal", message: "the e2e fake failed this upload" });
    }
    // storage-js sends a Blob as a multipart form, under the empty name.
    const form = await new Response(raw, { headers: { "content-type": req.headers["content-type"] } }).formData();
    const file = form.get("");
    const name = url.pathname.slice(UPLOAD_PATH.length);
    state.uploads.set(name, { type: file.type, bytes: Buffer.from(await file.arrayBuffer()) });
    return send(res, 200, { Id: randomUUID(), Key: `blog-images/${name}` });
  }

  function handlePublicObject(res, url) {
    const found = state.uploads.get(url.pathname.slice(PUBLIC_PATH.length));
    if (!found) return send(res, 404, { statusCode: "404", error: "not_found", message: "Object not found" });
    res.writeHead(200, { ...CORS, "content-type": found.type, "content-length": found.bytes.length });
    res.end(found.bytes);
  }

  function notFound(req, res, url) {
    state.unhandled.push(`${req.method} ${url.pathname}${url.search}`);
    send(res, 404, { message: "the e2e fake does not implement this", path: url.pathname });
  }

  // ---- the HTTP server

  async function readRaw(req) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    return Buffer.concat(chunks);
  }

  function parseBody(req, raw) {
    const text = raw.toString("utf8");
    if (!text) return undefined;
    const type = String(req.headers["content-type"] ?? "");
    try {
      if (type.includes("application/x-www-form-urlencoded")) return Object.fromEntries(new URLSearchParams(text));
      return JSON.parse(text);
    } catch {
      return undefined;
    }
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://fake.local");
    if (req.method === "OPTIONS") {
      return send(res, 204, undefined, {
        "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "*",
        "access-control-max-age": "600",
      });
    }
    const principal = principalOf(req);
    const raw = await readRaw(req);
    // A file is not text: the log keeps no body of an upload.
    const body = url.pathname.startsWith("/storage/") ? undefined : parseBody(req, raw);
    const entry = {
      n: ++state.counter,
      method: req.method,
      path: url.pathname,
      query: url.search,
      auth:
        principal.kind === "user"
          ? { kind: "user", sub: principal.sub, email: principal.email, admin: principal.admin, clientId: principal.clientId }
          : principal.kind === "invalid"
            ? { kind: "invalid", reason: principal.reason }
            : { kind: principal.kind },
      accept: req.headers.accept ?? null,
      prefer: req.headers.prefer ?? null,
      origin: req.headers.origin ?? null,
      body: redact(body),
      status: 0,
    };
    state.log.push(entry);
    res.on("finish", () => {
      entry.status = res.statusCode;
    });
    try {
      if (url.pathname.startsWith("/rest/v1/")) {
        if (!apiKeyOk(req)) {
          return send(res, 401, { message: "No API key found in request", hint: "No `apikey` request header or url param was found." });
        }
        return handleRest(req, res, url, body, principal);
      }
      if (req.method === "POST" && url.pathname.startsWith(UPLOAD_PATH)) {
        return await handleUpload(req, res, url, raw, principal);
      }
      if (req.method === "GET" && url.pathname.startsWith(PUBLIC_PATH)) return handlePublicObject(res, url);
      if (url.pathname.startsWith("/auth/v1/")) return handleAuth(req, res, url, body, principal);
      if (
        url.pathname === "/.well-known/oauth-authorization-server/auth/v1" ||
        url.pathname === "/.well-known/openid-configuration/auth/v1"
      ) {
        return send(res, 200, metadata());
      }
      return notFound(req, res, url);
    } catch (error) {
      if (error instanceof PgError) return sendPgError(res, error);
      console.error("[fake-supabase] internal error:", error?.message ?? error);
      return send(res, 500, { message: "the e2e fake failed", detail: String(error?.message ?? error) });
    }
  });

  const sockets = new Set();
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? 0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  baseUrl = `http://127.0.0.1:${port}`;

  // ---- what a scenario step may read and change

  const snapshot = (value) => structuredClone(value);

  return {
    url: baseUrl,
    port,
    anonKey: ANON_KEY,
    users,
    baseline: { blogs: BASELINE_BLOGS.map((b) => blogOut(materializeBlog(b))) },

    setSiteUrl(url) {
      siteUrl = url;
    },

    /** Back to the baseline rows, no OAuth state, no log, Google signs in the admin. */
    reset() {
      state = freshState();
      for (const key of Object.keys(users)) Object.assign(users[key], structuredClone(USER_TEMPLATES[key]));
    },

    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve) => server.close(resolve));
    },

    // blogs: rows come back as the database returns them (microsecond timestamps)
    seedBlog(partial = {}) {
      const row = materializeBlog(partial);
      if (state.blogs.some((r) => r.slug === row.slug)) throw new Error(`fake: slug "${row.slug}" is already used`);
      state.blogs.push(row);
      return blogOut(row);
    },
    blog(id) {
      const row = state.blogs.find((r) => r.id === id || r.slug === id);
      return row ? blogOut(row) : null;
    },
    blogs() {
      return state.blogs.map(blogOut);
    },
    /** A change made behind the open tab: bumps `updated_at` as a write from MCP does, unless the patch has one. */
    updateBlog(id, patch) {
      const row = state.blogs.find((r) => r.id === id || r.slug === id);
      if (!row) throw new Error(`fake: no blog "${id}"`);
      const next = { ...patch };
      if (next.updated_at === undefined) next.updated_at = nowMicros();
      for (const [column, value] of Object.entries(next)) {
        if (!BLOG_COLUMNS.includes(column)) throw new Error(`fake: blogs has no column "${column}"`);
        row[column] = toStored(column, value);
      }
      return blogOut(row);
    },

    /** Rows of post_views: `{ slug, hour, source, views }`, the hour as an ISO string. */
    seedViews(rows) {
      state.postViews.push(...structuredClone(rows));
    },
    postViews: () => snapshot(state.postViews),
    /** Rows of post_likes: `{ slug, id, liked_at }`, the time as an ISO string. */
    seedLikes(rows) {
      state.postLikes.push(...structuredClone(rows));
    },
    postLikes: () => snapshot(state.postLikes),

    /** The next upload to blog-images is answered with an error. */
    failNextUpload() {
      state.failUpload = true;
    },

    // sessions
    issueSession,
    /** Who the Google button signs in: "admin" (default) or "other". */
    setGoogleUser(which) {
      if (!users[which]) throw new Error(`fake: unknown user "${which}"`);
      state.googleUser = which;
    },

    // the OAuth server
    oauth: {
      registerClient: (input) => publicClient(registerClient(input)),
      clients: () => [...state.clients.values()].map(snapshot),
      /** Starts an authorization the way /oauth/authorize does, without an HTTP round trip. */
      newRequest(input = {}) {
        const client =
          input.clientId && state.clients.has(input.clientId)
            ? state.clients.get(input.clientId)
            : registerClient({
                client_name: input.clientName ?? "Claude Code",
                redirect_uris: [input.redirectUri ?? "http://localhost:53682/callback"],
                token_endpoint_auth_method: "none",
              });
        const redirectUri = input.redirectUri ?? client.redirect_uris[0];
        const verifier = randomBytes(32).toString("base64url");
        const request = createAuthorization({
          clientId: client.client_id,
          redirectUri,
          state: input.state ?? randomBytes(6).toString("base64url"),
          scope: input.scope,
          challenge: sha256Base64Url(verifier),
          method: "S256",
        });
        const consent = new URL("/oauth/consent", siteUrl ?? "http://localhost");
        consent.searchParams.set("authorization_id", request.id);
        return {
          id: request.id,
          clientId: client.client_id,
          redirectUri,
          state: request.state,
          codeVerifier: verifier,
          consentUrl: consent.toString(),
        };
      },
      /** The user has allowed this app before, so the next read of a request approves it. */
      grant(user, clientId) {
        state.grants.add(`${user.id}:${clientId}`);
      },
      requests: () => [...state.oauthRequests.values()].map(snapshot),
      request: (id) => snapshot(state.oauthRequests.get(id) ?? null),
      expire(id) {
        const request = state.oauthRequests.get(id);
        if (!request) throw new Error(`fake: no authorization request "${id}"`);
        request.expires_at = Date.now() - 1;
        request.status = "expired";
      },
      markUsed(id) {
        const request = state.oauthRequests.get(id);
        if (!request) throw new Error(`fake: no authorization request "${id}"`);
        request.status = "used";
      },
    },

    // the requests it received, oldest first. A filter may give a path prefix and a method.
    requests(filter = {}) {
      return state.log
        .filter((r) => (!filter.prefix || r.path.startsWith(filter.prefix)) && (!filter.method || r.method === filter.method))
        .map(snapshot);
    },
    unhandled: () => [...state.unhandled],
  };
}
