// Posts that are a whole HTML page: the public page (the site's bar over a
// sandboxed frame), the raw address the frame loads, and what the page in it may
// and may not do.
//
// The site caches /blog/<slug> and /raw/<slug>, and keeps them on disk for a
// --skip-build run, so every slug here carries this run's own stamp.
import assert from "node:assert/strict";
import { assertTriesFailed, HOSTILE_PAGE, watchPostsApi } from "../hostile-page.mjs";
import { hydrated } from "../looks.mjs";

const RUN = Date.now().toString(36);
const BASELINE = "/blog/2026/12/01/e2e-baseline-post";
const WIDE = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };

/** A whole page around `body`, with `style` as its stylesheet. */
const htmlPage = (body, style = "") => `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>body { margin: 0; font-family: 'Be Vietnam Pro', 'Segoe UI', sans-serif; } ${style}</style>
</head>
<body>
${body}
</body>
</html>
`;

/** The page of the board A-site-bar: its own colors, a heading, text, a ring. */
const BOARD_PAGE = htmlPage(
  `<main>
  <section>
    <h1>Vòng hash nhất quán</h1>
    <p class="lead">Với <code>hash(key) % N</code>, đi từ 4 lên 5 shard làm khoảng 80% key đổi chỗ. Trên vòng hash, thêm một node chỉ chuyển khoảng 1/(N+1) số key.</p>
    <p><code>user-42</code> có hash 30, đi theo chiều kim đồng hồ tới vị trí 40 nên thuộc về C. <code>user-77</code> có hash 60 thuộc về B.</p>
    <div class="buttons"><button class="solid">Thêm node D</button><button>Bỏ node B</button></div>
  </section>
  <svg viewBox="0 0 420 420" role="img" aria-label="Vòng hash với ba node A, B, C, mỗi node hai vị trí">
    <circle cx="210" cy="210" r="150" fill="none" stroke="#8fa6b3" stroke-width="2"/>
    ${[
      ["A1", 298.2, 88.6, "#a3204f"],
      ["B1", 360, 210, "#0a5f78"],
      ["C1", 298.2, 331.4, "#4b5f0c"],
      ["A2", 163.6, 352.7, "#a3204f"],
      ["B2", 67.3, 256.4, "#0a5f78"],
      ["C2", 88.6, 121.8, "#4b5f0c"],
    ]
      .map(
        ([label, x, y, color]) =>
          `<circle cx="${x}" cy="${y}" r="15" fill="${color}"/><text x="${x}" y="${y - 22}" text-anchor="middle" font-weight="700" fill="${color}">${label}</text>`,
      )
      .join("")}
  </svg>
</main>`,
  `body { background: #dbe6ec; color: #10222e; }
  main { box-sizing: border-box; min-height: 100vh; padding: 56px 24px; display: flex; flex-wrap: wrap; align-items: center; gap: 48px 72px; }
  section { flex: 1 1 300px; min-width: 0; }
  h1 { margin: 0 0 24px; font-weight: 800; font-size: clamp(40px, 6vw, 72px); line-height: 1.02; }
  p { font-size: 17px; line-height: 1.6; max-width: 34em; }
  .lead { font-size: 20px; }
  .buttons { display: flex; flex-wrap: wrap; gap: 12px; }
  button { min-height: 48px; padding: 0 22px; border: 2px solid #10222e; background: transparent; color: #10222e; font: inherit; font-weight: 600; }
  button.solid { background: #10222e; color: #ffffff; }
  svg { flex: 1 1 300px; min-width: 0; max-width: 460px; height: auto; }`,
);

/** A page with no background of its own. */
const PLAIN_PAGE = htmlPage(`<p style="margin: 24px">A page that sets no background.</p>`);

const TALL_PAGE = htmlPage(
  `${Array.from({ length: 120 }, (_, i) => `<p style="margin: 24px">Paragraph ${i + 1}</p>`).join("\n")}
<p id="last" style="margin: 24px">The last line of the page.</p>`,
);

const LINKS_PAGE = htmlPage(
  `<p style="margin: 24px"><a id="in-page" href="#part-2">To part 2</a></p>
<p style="margin: 24px"><a id="top" target="_top" href="${BASELINE}">The baseline post, in the whole window</a></p>
<p style="margin: 24px"><a id="blank" target="_blank" href="${BASELINE}">The baseline post, in a new tab</a></p>
<div style="height: 1600px"></div>
<h2 id="part-2" style="margin: 24px">Part 2</h2>
<div style="height: 1600px"></div>
<script>
  try { window.top.location.href = "/about"; } catch (error) {}
  document.body.dataset.tried = "1";
</script>`,
);

function seed(fake, name, content, overrides = {}) {
  return fake.seedBlog({
    slug: `2026/12/27/e2e-html-${name}-${RUN}`,
    title: `E2E html ${name}`,
    description: `The ${name} page of the HTML post steps.`,
    content,
    format: "html",
    is_published: true,
    ...overrides,
  });
}

const postPath = (row) => `/blog/${row.slug}`;
const rawPath = (row) => `/raw/${row.slug}`;

/** The frame of the post `row` on the page, once its document has loaded. */
async function frameOf(page, row) {
  const element = page.locator(`iframe[title="${row.title}"]`);
  await element.waitFor();
  const frame = await (await element.elementHandle()).contentFrame();
  await frame.waitForURL(`**${rawPath(row)}*`, { waitUntil: "load" });
  return frame;
}

/** A write through the API, as the admin's browser makes it; it refreshes the public pages. */
async function put(ctx, row, patch) {
  await ctx.login.asAdmin();
  const res = await ctx.page.request.put(`${ctx.baseUrl}/api/posts/${row.id}`, { data: patch });
  assert.equal(res.status(), 200, `PUT ${row.slug}: ${await res.text()}`);
}

/**
 * The frame sits under the bar, spans the window and ends at its bottom, and the
 * window itself does not scroll.
 */
async function assertFills(page, where) {
  const m = await page.evaluate(() => {
    window.scrollTo(0, 100_000);
    const frame = document.querySelector("iframe").getBoundingClientRect();
    // Only a chapter has a bar under its frame; it is then the last thing in the window.
    const chapters = document.querySelector('nav[aria-label="Chapters"]')?.getBoundingClientRect();
    const root = document.scrollingElement;
    return {
      top: frame.top,
      gap: chapters ? chapters.top - frame.bottom : 0,
      bottom: chapters ? chapters.bottom : frame.bottom,
      left: frame.left,
      width: frame.width,
      barBottom: document.querySelector(".site-navbar").getBoundingClientRect().bottom,
      windowWidth: root.clientWidth,
      windowHeight: window.innerHeight,
      scrollHeight: root.scrollHeight,
      clientHeight: root.clientHeight,
      scrollY: window.scrollY,
    };
  });
  const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1, `${where}: ${what}, got ${a} and ${b}`);
  near(m.top, m.barBottom, "the frame starts under the bar");
  near(m.gap, 0, "the chapter bar touches the frame");
  near(m.bottom, m.windowHeight, "the frame, or its chapter bar, ends at the bottom of the window");
  near(m.left, 0, "the frame starts at the left edge");
  near(m.width, m.windowWidth, "the frame spans the window");
  assert.ok(m.scrollHeight <= m.clientHeight, `${where}: the window scrolls (${m.scrollHeight} > ${m.clientHeight})`);
  assert.equal(m.scrollY, 0, `${where}: the window moved`);
}

/** The frame scrolls, and its last line comes into view. */
async function assertLastLine(frame, where) {
  const m = await frame.evaluate(() => {
    window.scrollTo(0, 1_000_000);
    const last = document.getElementById("last").getBoundingClientRect();
    return { top: last.top, bottom: last.bottom, height: window.innerHeight, scrollY: window.scrollY };
  });
  assert.ok(m.scrollY > 0, `${where}: the frame did not scroll`);
  assert.ok(m.top >= 0 && m.bottom <= m.height, `${where}: the last line is out of reach`);
}

/** The color the screen shows at a point, whoever painted it. */
async function pixelAt(page, x, y) {
  const png = await page.screenshot({ clip: { x, y, width: 1, height: 1 } });
  return page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const painter = canvas.getContext("2d");
    painter.drawImage(image, 0, 0);
    return Array.from(painter.getImageData(0, 0, 1, 1).data.slice(0, 3));
  }, png.toString("base64"));
}

export const steps = [
  {
    name: "html-post-page",
    async run(ctx) {
      const { page, baseUrl, fake } = ctx;
      const board = seed(fake, "board", BOARD_PAGE);
      const plain = seed(fake, "plain", PLAIN_PAGE);

      for (const size of [WIDE, PHONE]) {
        for (const scheme of ["light", "dark"]) {
          const look = `${size.width} ${scheme}`;
          await page.setViewportSize(size);
          await page.emulateMedia({ colorScheme: scheme });

          await page.goto(`${baseUrl}${postPath(board)}`);
          const frame = await frameOf(page, board);
          await frame.getByRole("heading", { level: 1, name: "Vòng hash nhất quán" }).waitFor();
          assert.equal(
            await page.evaluate(() => document.documentElement.classList.contains("dark")),
            scheme === "dark",
            `${look}: the site follows the theme`,
          );
          await page.locator(".site-navbar").waitFor();
          assert.equal(await page.locator(".site-footer").isVisible(), false, `${look}: no footer`);
          assert.equal(await page.locator("main h1, main article").count(), 0, `${look}: no title block`);
          assert.equal(await page.getByText(board.description).count(), 0, `${look}: no description around the page`);
          assert.deepEqual(
            await frame.evaluate(() => {
              const style = getComputedStyle(document.body);
              return [style.backgroundColor, style.color];
            }),
            ["rgb(219, 230, 236)", "rgb(16, 34, 46)"],
            `${look}: the page keeps its own colors`,
          );
          await assertFills(page, look);
          await ctx.shot(`board page ${look}`);

          await page.goto(`${baseUrl}${postPath(plain)}`);
          const bare = await frameOf(page, plain);
          await bare.getByText("A page that sets no background.").waitFor();
          assert.deepEqual(
            await pixelAt(page, size.width - 40, size.height - 40),
            [255, 255, 255],
            `${look}: a page with no background is white`,
          );
          await ctx.shot(`page without a background ${look}`);
        }
      }
    },
  },

  {
    name: "html-post-one-scroll-bar",
    timeoutMs: 180_000,
    async run(ctx) {
      const { page, baseUrl, fake, login } = ctx;
      const tall = seed(fake, "tall", TALL_PAGE);
      // The write refreshes /blog, where this newest post is then the featured one.
      await put(ctx, tall, { is_published: true });

      for (const who of ["logged out", "admin"]) {
        if (who === "admin") await login.asAdmin();
        else await login.asNobody();

        for (const size of [WIDE, PHONE]) {
          await page.setViewportSize(size);
          for (const way of ["visit", "click on /blog"]) {
            const where = `${who}, ${size.width} px, ${way}`;
            if (way === "visit") {
              await page.goto(`${baseUrl}${postPath(tall)}`);
            } else {
              await page.goto(`${baseUrl}/blog`);
              const link = page.getByRole("link", { name: `Latest post: ${tall.title}` });
              await hydrated(link);
              await link.click();
              await page.waitForURL(`**${postPath(tall)}`);
            }
            const frame = await frameOf(page, tall);
            await frame.locator("#last").waitFor({ state: "attached" });
            if (who === "admin") await page.locator(".admin-toolbar").waitFor();
            await assertFills(page, where);
            await assertLastLine(frame, where);
            await ctx.shot(`${where}, scrolled to the end`);
          }
        }
      }
    },
  },

  {
    name: "html-post-featured",
    async run(ctx) {
      const { page, baseUrl, fake, login } = ctx;
      const newest = seed(fake, "featured", BOARD_PAGE);
      await put(ctx, newest, { is_published: true });
      await login.asNobody();

      await page.goto(`${baseUrl}/blog`);
      const featured = page.getByRole("link", { name: `Latest post: ${newest.title}` });
      await featured.waitFor();
      const text = await featured.innerText();
      assert.ok(text.includes(newest.title), "the featured post has its title");
      assert.ok(text.includes(newest.description), "the featured post has its description");
      assert.match(text, /\d{1,2} [A-Z][a-z]{2} \d{4}/, "the featured post has its date");
      assert.doesNotMatch(text, /min read/, "an HTML post has no read time");
      assert.equal(await featured.getAttribute("href"), postPath(newest));
      await ctx.shot("an HTML post featured on blog");
    },
  },

  {
    name: "html-post-isolated",
    async run(ctx) {
      const { page, context, baseUrl, fake, login } = ctx;
      const hostile = seed(fake, "hostile", HOSTILE_PAGE);
      await login.asAdmin();

      // The login is real: the site's own page reads the cookie and the posts API.
      await page.goto(`${baseUrl}/about`);
      assert.match(await page.evaluate(() => document.cookie), /sb-/);
      assert.equal(await page.evaluate(() => fetch("/api/posts").then((res) => res.status)), 200);

      const posts = watchPostsApi(context);
      await page.goto(`${baseUrl}${postPath(hostile)}`);
      await assertTriesFailed(await frameOf(page, hostile));
      await ctx.shot("every try failed on the public page");

      const direct = await page.goto(`${baseUrl}${rawPath(hostile)}`);
      assert.match(direct.headers()["content-security-policy"], /^sandbox /);
      await assertTriesFailed(page);
      await ctx.shot("every try failed at the raw address");

      await posts.assertNoLogin();
    },
  },

  {
    name: "html-post-links",
    async run(ctx) {
      const { page, context, baseUrl, fake } = ctx;
      const links = seed(fake, "links", LINKS_PAGE);

      await page.goto(`${baseUrl}${postPath(links)}`);
      let frame = await frameOf(page, links);

      // The script asked for the whole window without a click: nothing moves.
      await frame.locator("body[data-tried]").waitFor();
      await page.waitForTimeout(1000);
      assert.equal(new URL(page.url()).pathname, postPath(links), "a script alone must not move the reader");

      await frame.locator("#in-page").click();
      await frame.waitForFunction(() => window.scrollY > 0);
      const heading = await frame.evaluate(() => document.getElementById("part-2").getBoundingClientRect().top);
      assert.ok(Math.abs(heading) < 50, `the in-page link scrolls to its heading, it is at ${heading}`);
      assert.equal(new URL(page.url()).pathname, postPath(links));
      await ctx.shot("an in-page link scrolled inside the frame");

      await frame.evaluate(() => window.scrollTo(0, 0));
      const [tab] = await Promise.all([context.waitForEvent("page"), frame.locator("#blank").click()]);
      await tab.getByRole("heading", { level: 1, name: "E2E baseline post" }).waitFor();
      assert.equal(
        await tab.evaluate(() => {
          localStorage.setItem("e2e-html-post", "works");
          return localStorage.getItem("e2e-html-post");
        }),
        "works",
        "the new tab is a normal tab, not a sandboxed one",
      );
      await ctx.shot("target _blank opened a normal tab", { page: tab });
      await tab.close();

      await page.bringToFront();
      frame = await frameOf(page, links);
      await frame.locator("#top").click();
      await page.waitForURL(`**${BASELINE}`);
      await page.getByRole("heading", { level: 1, name: "E2E baseline post" }).waitFor();
      assert.equal(await page.locator("iframe").count(), 0, "the other post took the whole window");
      await ctx.shot("target _top opened another post");
    },
  },

  {
    name: "html-post-refresh",
    async run(ctx) {
      const { page, baseUrl, fake, login } = ctx;
      const row = seed(fake, "refresh", htmlPage("<p>The first text.</p>"));

      // Two visits, so the second one comes from the cache.
      for (let visit = 0; visit < 2; visit += 1) {
        await page.goto(`${baseUrl}${postPath(row)}`);
        await (await frameOf(page, row)).getByText("The first text.").waitFor();
      }

      const content = htmlPage("<p>The second text.</p>");
      await put(ctx, row, { content, expected_updated_at: row.updated_at });
      await login.asNobody();

      await page.goto(`${baseUrl}${postPath(row)}`);
      const frame = await frameOf(page, row);
      assert.equal((await frame.locator("body").innerText()).trim(), "The second text.");
      await ctx.shot("the next visit shows the new text");
      assert.equal(await (await page.request.get(`${baseUrl}${rawPath(row)}`)).text(), content);
    },
  },

  {
    // An article the readers already have a link to moves into a series.
    name: "html-post-chapter",
    async run(ctx) {
      const { page, baseUrl, fake } = ctx;
      const row = seed(fake, "chapter", BOARD_PAGE);
      const chapterPath = `/series/java-core/${row.slug}`;
      const neighbor = (name, title, guide_order) =>
        seed(fake, name, "<p>A normal chapter.</p>", {
          title,
          format: "normal",
          type: "guide",
          tags: "java-core",
          guide_section: "internals",
          guide_order,
        });
      const before = neighbor("before", "E2E part 2: data types and the memory model", 2);
      const after = neighbor("after", "E2E part 3: a deep dive into objects", 4);

      await page.goto(`${baseUrl}${postPath(row)}`);
      await frameOf(page, row);
      assert.equal(new URL(page.url()).pathname, postPath(row), "an article stays under /blog");

      await put(ctx, row, {
        type: "guide",
        tags: "java-core",
        guide_section: "internals",
        guide_order: 3,
        expected_updated_at: row.updated_at,
      });

      // The page made before the move may be served once while the new one is made.
      const deadline = Date.now() + 20_000;
      while (new URL(page.url()).pathname !== chapterPath && Date.now() < deadline) {
        await page.goto(`${baseUrl}${postPath(row)}`);
        await page.waitForURL(`**${chapterPath}`, { timeout: 1000 }).catch(() => {});
      }
      assert.equal(new URL(page.url()).pathname, chapterPath, "the old address leads to the chapter");

      for (const size of [WIDE, PHONE]) {
        await page.setViewportSize(size);
        await page.goto(`${baseUrl}${chapterPath}`);
        const frame = await frameOf(page, row);
        await frame.getByRole("heading", { level: 1, name: "Vòng hash nhất quán" }).waitFor();
        assert.equal(await page.locator("main h1, main article").count(), 0, `${size.width}: no title block`);
        await assertFills(page, `chapter ${size.width}`);
        const bar = page.getByRole("navigation", { name: "Chapters" });
        assert.deepEqual(
          await bar.getByRole("link").evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
          [`/series/java-core/${before.slug}`, "/series/java-core", `/series/java-core/${after.slug}`],
          `${size.width}: the bar leads to the chapter before, the series and the chapter after`,
        );
        assert.equal(
          await bar.evaluate((nav) => nav.scrollWidth <= nav.clientWidth && nav.clientHeight < 60),
          true,
          `${size.width}: the bar is one line, and long titles are cut`,
        );
        await ctx.shot(`HTML chapter ${size.width}`);
      }

      await page.getByRole("navigation", { name: "Chapters" }).getByRole("link", { name: after.title }).click();
      await page.waitForURL(`**/series/java-core/${after.slug}`);
      await page.getByRole("heading", { level: 1, name: after.title }).waitFor();
    },
  },

  {
    name: "html-post-empty-and-gone",
    async run(ctx) {
      const { page, baseUrl, fake, login } = ctx;
      const row = seed(fake, "empty", "");

      const shown = await page.goto(`${baseUrl}${postPath(row)}`);
      assert.equal(shown.status(), 200);
      const frame = await frameOf(page, row);
      assert.equal(await frame.locator("body").innerText(), "");
      await page.locator(".site-navbar").waitFor();
      await assertFills(page, "an empty post");
      await ctx.shot("the bar over an empty area");

      await put(ctx, row, { is_published: false });
      await login.asNobody();

      const gone = await page.goto(`${baseUrl}${postPath(row)}`);
      assert.equal(gone.status(), 404);
      await ctx.shot("the unpublished post is gone");
      const raw = await page.request.get(`${baseUrl}${rawPath(row)}`);
      assert.equal(raw.status(), 404);
      assert.match(raw.headers()["content-security-policy"], /^sandbox /);
    },
  },
];
