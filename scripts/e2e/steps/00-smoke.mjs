// Smoke steps: the built site reads posts from the fake Supabase, and /admin
// tells a logged-out visitor from the admin. They also exercise the runner's
// own pieces (the fake's REST and auth endpoints, the login helper) so a break
// there shows up here before it confuses a later step.
import assert from "node:assert/strict";

const googleButton = (page) => page.getByRole("button", { name: /Continue with Google/i });

export const steps = [
  {
    name: "smoke-blog",
    async run(ctx) {
      const { page, baseUrl, fake } = ctx;

      // /blog is rendered at build time and revalidates on a timer, so it lists
      // what the fake held during the build: the baseline post.
      const [baseline] = fake.baseline.blogs;
      await page.goto(`${baseUrl}/blog`);
      await page.getByText(baseline.title).first().waitFor();
      await ctx.shot("blog-lists-the-baseline-post");

      await page.goto(`${baseUrl}/blog/${baseline.slug}`);
      await page.getByRole("heading", { level: 1, name: baseline.title }).waitFor();
      await page.getByText("Baseline body text.").first().waitFor();
      await ctx.shot("baseline-post-page");

      // A post seeded now is not in the build, so its own page is rendered on
      // the first visit, from a query that the fake logs.
      const seeded = fake.seedBlog({
        slug: "2026/12/16/e2e-smoke-seeded",
        title: "E2E seeded post",
        content: "<p>Seeded body text.</p>",
        is_published: true,
      });
      await page.goto(`${baseUrl}/blog/${seeded.slug}`);
      await page.getByRole("heading", { level: 1, name: seeded.title }).waitFor();
      await page.getByText("Seeded body text.").first().waitFor();
      await ctx.shot("seeded-post-page");

      const reads = fake
        .requests({ prefix: "/rest/v1/blogs", method: "GET" })
        .filter((r) => decodeURIComponent(r.query).includes(`slug=eq.${seeded.slug}`));
      assert.ok(reads.length > 0, "the page did not ask the fake for the seeded post");
      assert.ok(
        reads.every((r) => r.auth.kind === "anon"),
        "a public page must read with the anon key",
      );
    },
  },

  {
    name: "smoke-load-settles",
    async run(ctx) {
      const { page, context, baseUrl, fake } = ctx;
      const [baseline] = fake.baseline.blogs;
      const url = `${baseUrl}/blog/${baseline.slug}`;

      // React's hidden copy of streamed content is gone in a moment on most
      // loads. This one stays for a second on every load, so a `goto` or
      // `reload` of the runner that returns early is caught each time.
      await context.addInitScript((title) => {
        document.addEventListener("DOMContentLoaded", () => {
          const copy = document.createElement("div");
          copy.hidden = true;
          copy.id = "S:held";
          copy.textContent = title;
          document.body.append(copy);
          window.heldCopyAdded = true;
          setTimeout(() => copy.remove(), 1000);
        });
      }, baseline.title);

      const assertSettled = async (target, call) => {
        const state = await target.evaluate(() => ({
          added: window.heldCopyAdded === true,
          copies: document.querySelectorAll('[hidden][id^="S:"]').length,
        }));
        assert.ok(state.added, `${call}: the held copy was never added`);
        assert.equal(state.copies, 0, `${call}: returned while a hidden copy was still in the document`);
      };

      await page.goto(url);
      await assertSettled(page, "goto");
      await page.reload();
      await assertSettled(page, "reload");
      // A tab the step opens itself.
      const tab = await context.newPage();
      await tab.goto(url);
      await assertSettled(tab, "goto in a new page");

      await page.getByRole("heading", { level: 1, name: baseline.title }).waitFor();
      await ctx.shot("settled-post-page");
    },
  },

  {
    name: "smoke-admin",
    async run(ctx) {
      const { page, baseUrl, fake, users } = ctx;

      await ctx.login.asNobody();
      await page.goto(`${baseUrl}/admin`);
      await googleButton(page).waitFor();
      await ctx.shot("logged-out-shows-google-button");

      const draft = fake.seedBlog({
        slug: "2026/12/16/e2e-smoke-draft",
        title: "E2E smoke draft",
        content: "<p>Draft body.</p>",
        is_published: false,
      });
      await ctx.login.asAdmin();
      await page.goto(`${baseUrl}/admin`);
      await page.getByText(draft.title).first().waitFor();
      assert.equal(await googleButton(page).count(), 0, "the admin must not see the login button");
      await ctx.shot("admin-sees-the-draft");

      const asAdmin = fake
        .requests({ prefix: "/rest/v1/blogs" })
        .filter((r) => r.auth.kind === "user" && r.auth.admin && r.auth.email === users.admin.email);
      assert.ok(asAdmin.length > 0, "the site did not query the table with the admin's token");

      // Another Google user is signed in but is not the admin.
      await ctx.login.asOtherUser();
      await page.goto(`${baseUrl}/admin`);
      // By role, not by text: while React streams the page, a hidden copy of
      // the heading sits in the DOM for a moment and a text locator sees two.
      await page.getByRole("heading", { name: "Unauthorized" }).waitFor();
      assert.equal(await page.getByText(draft.title).count(), 0, "a reader must not see the draft");
      await ctx.shot("other-user-is-refused");
    },
  },

  {
    name: "smoke-google-login",
    async run(ctx) {
      const { page, baseUrl, fake } = ctx;
      const draft = fake.seedBlog({
        slug: "2026/12/16/e2e-smoke-google",
        title: "E2E google draft",
        content: "<p>Draft body.</p>",
        is_published: false,
      });

      // The button goes to the fake's authorize endpoint, which sends the
      // browser straight back to /auth/callback with a code; the site swaps the
      // code for a session (PKCE) and lands on /admin as the admin.
      await page.goto(`${baseUrl}/admin`);
      await googleButton(page).click();
      await page.getByText(draft.title).first().waitFor();
      assert.equal(new URL(page.url()).pathname, "/admin");
      await ctx.shot("signed-in-through-google");

      assert.ok(fake.requests({ prefix: "/auth/v1/authorize" }).length > 0, "no call to authorize");
      assert.ok(
        fake.requests({ prefix: "/auth/v1/token" }).some((r) => r.query.includes("grant_type=pkce") && r.status === 200),
        "no good PKCE exchange",
      );
    },
  },
];
