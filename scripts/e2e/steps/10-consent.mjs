// The Allow page (/oauth/consent), driven the way Claude Code's login drives it:
// the OAuth server of the fake sends the browser here with an authorization_id,
// and the page decides. `fake.oauth.newRequest()` stands in for the first leg
// (register, authorize); the app's own address is answered by the browser
// context, so the step sees where the browser went without a listener.
import assert from "node:assert/strict";

// Where the fake app (Claude Code) asks to be sent back. Nothing listens there:
// the step answers it itself, see `answerApp`.
const APP = "http://localhost:53682";
const APP_CALLBACK = `${APP}/callback`;
// Every call that the site makes to the OAuth endpoints of Supabase Auth.
const OAUTH = "/auth/v1/oauth";
const AUTHORIZATIONS = `${OAUTH}/authorizations`;
const SHORT_ERROR = "Yêu cầu này không dùng được";

const googleButton = (page) => page.getByRole("button", { name: /Continue with Google/i });
const allowButton = (page) => page.getByRole("button", { name: "Cho phép", exact: true });
const denyButton = (page) => page.getByRole("button", { name: "Từ chối", exact: true });
const continueLink = (page) => page.getByRole("link", { name: "Tiếp tục", exact: true });
// By the paragraph, not by role alone: Next's route announcer is a role=alert too.
const notice = (page, text) => page.locator("p[role=alert]", { hasText: text });

const newRequest = (ctx, input = {}) =>
  ctx.fake.oauth.newRequest({ clientName: "Claude Code", redirectUri: APP_CALLBACK, ...input });

/** Answers the app's address inside the browser and returns the addresses it was asked for. */
async function answerApp(ctx) {
  const hits = [];
  await ctx.context.route(`${APP}/**`, (route) => {
    hits.push(route.request().url());
    return route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: "<!doctype html><title>app</title><p>The app has its answer.</p>",
    });
  });
  return hits;
}

/**
 * A press before React has hydrated the button is lost, so wait until the
 * button carries React's own mark of a hydrated node.
 */
async function hydrated(page, button) {
  await button.waitFor();
  await button.evaluate(
    (node) =>
      new Promise((resolve, reject) => {
        const deadline = Date.now() + 10_000;
        const check = () => {
          if (Object.keys(node).some((key) => key.startsWith("__reactProps$"))) return resolve();
          if (Date.now() > deadline) return reject(new Error("the button was never hydrated"));
          setTimeout(check, 50);
        };
        check();
      }),
  );
}

const sentBackTo = (page) => page.waitForURL((url) => url.origin === APP);

/** The calls the fake got from the site on the OAuth endpoints, in order. */
const oauthCalls = (fake, method) => fake.requests({ prefix: OAUTH, method });

export const steps = [
  {
    name: "consent-logged-out",
    async run(ctx) {
      const { page, fake, users } = ctx;
      const request = newRequest(ctx);
      await ctx.login.asNobody();

      const response = await page.goto(request.consentUrl);

      // The page may not be framed, and may not be indexed.
      const headers = response.headers();
      assert.equal(headers["x-frame-options"], "DENY", "X-Frame-Options must forbid framing");
      assert.match(
        headers["content-security-policy"] ?? "",
        /frame-ancestors 'none'/,
        "the CSP must forbid framing",
      );
      const robots = await page.locator('meta[name="robots"]').getAttribute("content");
      assert.match(robots ?? "", /noindex/, "the page must ask not to be indexed");

      await googleButton(page).waitFor();
      assert.equal(await allowButton(page).count(), 0, "nobody is logged in: no Allow button");
      assert.deepEqual(oauthCalls(fake), [], "a logged-out visitor must cause no OAuth call");
      await ctx.shot("logged-out-shows-google-button");

      await hydrated(page, googleButton(page));
      await googleButton(page).click();

      // Google sends the browser to /auth/callback with the page's own path in
      // `next`; the callback follows it, so the browser lands on the same request.
      await allowButton(page).waitFor();
      await denyButton(page).waitFor();
      const here = new URL(page.url());
      assert.equal(here.pathname, "/oauth/consent");
      assert.equal(here.searchParams.get("authorization_id"), request.id);

      const authorize = fake.requests({ prefix: "/auth/v1/authorize" });
      assert.ok(authorize.length > 0, "the Google button did not call authorize");
      const redirectTo = new URL(new URLSearchParams(authorize[0].query).get("redirect_to"));
      assert.equal(redirectTo.pathname, "/auth/callback");
      assert.equal(redirectTo.searchParams.get("next"), `/oauth/consent?authorization_id=${request.id}`);

      assert.equal(fake.oauth.request(request.id).status, "pending", "logging in must not decide anything");
      assert.equal(oauthCalls(fake, "POST").length, 0);
      assert.ok(await page.getByText(users.admin.email).first().isVisible());
      await ctx.shot("after-google-login-allow-and-deny");
    },
  },

  {
    name: "consent-allow",
    async run(ctx) {
      const { page, fake, users } = ctx;
      const request = newRequest(ctx);
      const hits = await answerApp(ctx);
      await ctx.login.asAdmin();

      await page.goto(request.consentUrl);
      await allowButton(page).waitFor();

      // The name the app chose, as text, and where the browser goes after.
      assert.equal(await page.getByTestId("client-name").textContent(), "Claude Code");
      assert.equal(await page.getByTestId("redirect-uri").textContent(), "localhost:53682");
      await page.getByText(APP_CALLBACK, { exact: true }).waitFor();
      await page.getByText("Tên này do ứng dụng tự đặt").waitFor();

      // Opening the page decided nothing, and one page view read the details once.
      const before = fake.oauth.request(request.id);
      assert.equal(before.status, "pending");
      assert.equal(before.code, null);
      assert.equal(oauthCalls(fake, "POST").length, 0, "nothing may be approved before the press");
      assert.equal(
        fake.requests({ prefix: AUTHORIZATIONS, method: "GET" }).length,
        1,
        "one page view must read the details exactly once",
      );
      await ctx.shot("allow-page-before-the-press");

      await hydrated(page, allowButton(page));
      await allowButton(page).click();
      await sentBackTo(page);

      const back = new URL(page.url());
      assert.equal(`${back.origin}${back.pathname}`, APP_CALLBACK);
      const code = back.searchParams.get("code");
      assert.ok(code, "the app must get a code");
      assert.equal(back.searchParams.get("state"), request.state);
      assert.equal(back.searchParams.get("error"), null);
      assert.equal(hits.length, 1);
      await ctx.shot("browser-at-the-app-address-with-a-code");

      const after = fake.oauth.request(request.id);
      assert.equal(after.status, "approved");
      assert.equal(after.code, code);
      const posts = fake.requests({ prefix: AUTHORIZATIONS, method: "POST" });
      assert.equal(posts.length, 1);
      assert.equal(posts[0].body.action, "approve");
      // The site calls as the admin, from its server: no Origin header.
      assert.equal(posts[0].auth.kind, "user");
      assert.equal(posts[0].auth.email, users.admin.email);
      assert.equal(posts[0].origin, null);
    },
  },

  {
    name: "consent-deny",
    async run(ctx) {
      const { page, fake } = ctx;
      const request = newRequest(ctx);
      const hits = await answerApp(ctx);
      await ctx.login.asAdmin();

      await page.goto(request.consentUrl);
      await hydrated(page, denyButton(page));
      await ctx.shot("deny-page-before-the-press");
      await denyButton(page).click();
      await sentBackTo(page);

      const back = new URL(page.url());
      assert.equal(`${back.origin}${back.pathname}`, APP_CALLBACK);
      assert.equal(back.searchParams.get("error"), "access_denied");
      assert.equal(back.searchParams.get("code"), null, "a denial must not carry a code");
      assert.equal(back.searchParams.get("state"), request.state);
      assert.equal(hits.length, 1);
      await ctx.shot("browser-at-the-app-address-with-access-denied");

      assert.equal(fake.oauth.request(request.id).status, "denied");
      const posts = fake.requests({ prefix: AUTHORIZATIONS, method: "POST" });
      assert.equal(posts.length, 1);
      assert.equal(posts[0].body.action, "deny");
    },
  },

  {
    name: "consent-already-allowed",
    async run(ctx) {
      const { page, fake, users } = ctx;
      const request = newRequest(ctx);
      // This admin allowed this app before, so reading the request approves it.
      fake.oauth.grant(users.admin, request.clientId);
      const hits = await answerApp(ctx);
      await ctx.login.asAdmin();

      await page.goto(request.consentUrl);
      await continueLink(page).waitFor();
      assert.equal(await allowButton(page).count(), 0, "no Allow button for an app allowed before");
      assert.equal(await denyButton(page).count(), 0);
      await ctx.shot("continue-before-the-press");

      // The page does not go on by itself: give it time to, then check.
      await page.waitForTimeout(1500);
      assert.equal(new URL(page.url()).pathname, "/oauth/consent", "the page must stay where it is");
      assert.deepEqual(hits, [], "nothing may reach the app before the press");
      // The address is shown without its query, where the code is.
      assert.equal(await page.getByTestId("redirect-target").textContent(), APP_CALLBACK);
      // innerText is what a reader sees: the code is in the link's href, not in the text.
      assert.ok(
        !(await page.locator("body").innerText()).includes("code="),
        "the code must not be printed",
      );

      await continueLink(page).click();
      await sentBackTo(page);
      const back = new URL(page.url());
      assert.equal(`${back.origin}${back.pathname}`, APP_CALLBACK);
      assert.ok(back.searchParams.get("code"), "the app must get a code");
      assert.equal(back.searchParams.get("state"), request.state);
      assert.equal(hits.length, 1);
      await ctx.shot("browser-at-the-app-address-after-continue");

      // The read approved it; the page itself asked for nothing more.
      assert.equal(fake.oauth.request(request.id).status, "approved");
      assert.equal(oauthCalls(fake, "POST").length, 0);
    },
  },

  {
    name: "consent-bad-request",
    async run(ctx) {
      const { page, baseUrl, fake } = ctx;
      await ctx.login.asAdmin();

      const expectShortError = async (url, name) => {
        await page.goto(url);
        await notice(page, SHORT_ERROR).waitFor();
        assert.equal(await allowButton(page).count(), 0, `${name}: no Allow button on an error`);
        assert.equal(await continueLink(page).count(), 0, `${name}: no Continue link on an error`);
        await ctx.shot(name);
      };

      // Without an id, and with an id that could change the path the call goes to:
      // neither may reach the OAuth endpoints.
      await expectShortError(`${baseUrl}/oauth/consent`, "missing-id");
      await expectShortError(
        `${baseUrl}/oauth/consent?authorization_id=..%2F..%2Fadmin`,
        "malformed-id",
      );
      assert.deepEqual(oauthCalls(fake), [], "a missing or malformed id must cause no OAuth call");

      const used = newRequest(ctx);
      fake.oauth.markUsed(used.id);
      await expectShortError(used.consentUrl, "used-request");

      const expired = newRequest(ctx);
      fake.oauth.expire(expired.id);
      await expectShortError(expired.consentUrl, "expired-request");

      // These two did reach the fake, which refused them.
      const reads = fake.requests({ prefix: AUTHORIZATIONS, method: "GET" });
      assert.equal(reads.length, 2);
      assert.ok(reads.every((r) => r.status === 400));
    },
  },

  {
    name: "consent-not-admin",
    async run(ctx) {
      const { page, fake, users } = ctx;
      const request = newRequest(ctx);
      // Another Google user opens the link and signs in with Google.
      fake.setGoogleUser("other");
      await ctx.login.asNobody();

      await page.goto(request.consentUrl);
      await hydrated(page, googleButton(page));
      await googleButton(page).click();

      await notice(page, "không có quyền").waitFor();
      await page.getByText(users.other.email).first().waitFor();
      assert.equal(await allowButton(page).count(), 0, "no Allow button for a user who is not the admin");
      assert.equal(await denyButton(page).count(), 0);
      assert.equal(await continueLink(page).count(), 0);
      assert.equal(new URL(page.url()).pathname, "/oauth/consent");
      await ctx.shot("refused-with-no-allow-button");

      // The page stopped before Supabase: reading the request would have tied it to this account.
      assert.deepEqual(oauthCalls(fake), [], "a non-admin must cause no call to the OAuth endpoints");
      const untouched = fake.oauth.request(request.id);
      assert.equal(untouched.status, "pending");
      assert.equal(untouched.user_id, null);
    },
  },
];
