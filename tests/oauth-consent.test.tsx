// @vitest-environment node
// Node, not happy-dom: the Server Action runs on the server, and the page is
// rendered to a string below, so there is no DOM to need.
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// What the mocked Supabase says. `user` is who the cookies belong to; the three
// OAuth calls are the ones the page and the action must not make too early.
const supabase = vi.hoisted(() => ({
  user: null as { email?: string } | null,
  oauth: {
    getAuthorizationDetails: vi.fn(),
    approveAuthorization: vi.fn(),
    denyAuthorization: vi.fn(),
  },
}));

// The real `isAdminUser` stays, so ADMIN_EMAIL decides here as it does in the app.
vi.mock("@/lib/supabase-server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/supabase-server")>()),
  getUser: async () => supabase.user,
  createSupabaseServerClient: async () => ({ auth: { oauth: supabase.oauth } }),
}));
// The real button builds a browser Supabase client; here it only has to be there.
vi.mock("@/app/admin/login-button", () => ({
  LoginButton: ({ next }: { next?: string }) => (
    <button type="button" data-next={next}>
      Continue with Google
    </button>
  ),
}));

import { decideAuthorization } from "@/app/oauth/consent/actions";
import ConsentPage, { metadata } from "@/app/oauth/consent/page";

const ADMIN = "admin@ttqteo.test";
const ID = "abc_123-XYZ";

const oauthCalls = () =>
  supabase.oauth.getAuthorizationDetails.mock.calls.length +
  supabase.oauth.approveAuthorization.mock.calls.length +
  supabase.oauth.denyAuthorization.mock.calls.length;

const details = (overrides: { name?: string; redirect_uri?: string } = {}) => ({
  data: {
    authorization_id: ID,
    redirect_uri: overrides.redirect_uri ?? "http://localhost:53682/callback",
    client: { id: "c1", name: overrides.name ?? "Claude Code", uri: "", logo_uri: "" },
    user: { id: "u1", email: ADMIN },
    scope: "email",
  },
  error: null,
});

const render = async (query: Record<string, string | string[] | undefined>) =>
  renderToStaticMarkup(await ConsentPage({ searchParams: Promise.resolve(query) }));

beforeEach(() => {
  vi.stubEnv("ADMIN_EMAIL", ADMIN);
  vi.spyOn(console, "error").mockImplementation(() => {});
  supabase.user = { email: ADMIN };
  supabase.oauth.getAuthorizationDetails.mockReset().mockResolvedValue(details());
  supabase.oauth.approveAuthorization
    .mockReset()
    .mockResolvedValue({ data: { redirect_url: "http://localhost:53682/callback?code=c1" }, error: null });
  supabase.oauth.denyAuthorization.mockReset().mockResolvedValue({
    data: { redirect_url: "http://localhost:53682/callback?error=access_denied" },
    error: null,
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("decideAuthorization", () => {
  it("approves for the admin, with the call that returns the address instead of redirecting", async () => {
    const result = await decideAuthorization(ID, "approve");
    expect(result).toEqual({ ok: true, redirectUrl: "http://localhost:53682/callback?code=c1" });
    expect(supabase.oauth.approveAuthorization).toHaveBeenCalledExactlyOnceWith(ID, {
      skipBrowserRedirect: true,
    });
    expect(supabase.oauth.denyAuthorization).not.toHaveBeenCalled();
  });

  it("denies for the admin, the same way", async () => {
    const result = await decideAuthorization(ID, "deny");
    expect(result).toEqual({
      ok: true,
      redirectUrl: "http://localhost:53682/callback?error=access_denied",
    });
    expect(supabase.oauth.denyAuthorization).toHaveBeenCalledExactlyOnceWith(ID, {
      skipBrowserRedirect: true,
    });
    expect(supabase.oauth.approveAuthorization).not.toHaveBeenCalled();
  });

  it("refuses a logged-out user, and calls nothing", async () => {
    supabase.user = null;
    for (const decision of ["approve", "deny"] as const) {
      expect(await decideAuthorization(ID, decision)).toEqual({ ok: false, reason: "logged-out" });
    }
    expect(oauthCalls()).toBe(0);
  });

  it("refuses a user who is not the admin, and calls nothing", async () => {
    supabase.user = { email: "someone.else@example.com" };
    for (const decision of ["approve", "deny"] as const) {
      expect(await decideAuthorization(ID, decision)).toEqual({ ok: false, reason: "not-admin" });
    }
    expect(oauthCalls()).toBe(0);
  });

  it("refuses everybody when ADMIN_EMAIL is not set, even a user with no email", async () => {
    vi.stubEnv("ADMIN_EMAIL", "");
    for (const user of [{ email: ADMIN }, { email: "" }, {}]) {
      supabase.user = user;
      expect(await decideAuthorization(ID, "approve")).toEqual({ ok: false, reason: "not-admin" });
    }
    vi.unstubAllEnvs();
    delete process.env.ADMIN_EMAIL;
    supabase.user = {};
    expect(await decideAuthorization(ID, "approve")).toEqual({ ok: false, reason: "not-admin" });
    expect(oauthCalls()).toBe(0);
  });

  it.each([
    ["an empty id", ""],
    ["a path in the id", "abc/../consent"],
    ["a query in the id", "abc?x=1"],
    ["a space", "abc def"],
    ["an encoded slash", "abc%2Fdef"],
    ["a very long id", "a".repeat(300)],
  ])("refuses %s before it asks who is logged in, and calls nothing", async (_name, id) => {
    expect(await decideAuthorization(id, "approve")).toEqual({ ok: false, reason: "request" });
    expect(oauthCalls()).toBe(0);
  });

  it("refuses a decision that is neither approve nor deny", async () => {
    expect(await decideAuthorization(ID, "maybe" as never)).toEqual({ ok: false, reason: "request" });
    expect(oauthCalls()).toBe(0);
  });

  it.each([
    ["a script address", "javascript:alert(1)"],
    ["a data address", "data:text/html,<script>alert(1)</script>"],
    ["a custom scheme", "vscode://callback?code=c1"],
    ["a file address", "file:///etc/passwd"],
    ["an address with no scheme", "//evil.example/cb"],
  ])("does not follow %s", async (_name, redirect_url) => {
    supabase.oauth.approveAuthorization.mockResolvedValue({ data: { redirect_url }, error: null });
    supabase.oauth.denyAuthorization.mockResolvedValue({ data: { redirect_url }, error: null });
    expect(await decideAuthorization(ID, "approve")).toEqual({ ok: false, reason: "bad-redirect" });
    expect(await decideAuthorization(ID, "deny")).toEqual({ ok: false, reason: "bad-redirect" });
  });

  it("tells a request that is gone from a server that is down", async () => {
    const answer = (error: { name: string; status?: number; code?: string }) =>
      supabase.oauth.approveAuthorization.mockResolvedValue({ data: null, error });
    answer({ name: "AuthApiError", status: 400, code: "oauth_authorization_used" });
    expect(await decideAuthorization(ID, "approve")).toEqual({ ok: false, reason: "request" });
    answer({ name: "AuthApiError", status: 404, code: "oauth_authorization_not_found" });
    expect(await decideAuthorization(ID, "approve")).toEqual({ ok: false, reason: "request" });
    answer({ name: "AuthApiError", status: 401 });
    expect(await decideAuthorization(ID, "approve")).toEqual({ ok: false, reason: "logged-out" });
    answer({ name: "AuthApiError", status: 503 });
    expect(await decideAuthorization(ID, "approve")).toEqual({ ok: false, reason: "unavailable" });
    answer({ name: "AuthRetryableFetchError", status: 0 });
    expect(await decideAuthorization(ID, "approve")).toEqual({ ok: false, reason: "unavailable" });
    supabase.oauth.approveAuthorization.mockRejectedValue(new Error("socket hang up"));
    expect(await decideAuthorization(ID, "approve")).toEqual({ ok: false, reason: "unavailable" });
  });
});

describe("the Allow page", () => {
  it("asks search engines not to index it", () => {
    expect(metadata.robots).toMatchObject({ index: false, follow: false });
  });

  it("shows the name that the app chose as text, never as HTML", async () => {
    const name = `<img src=x onerror="alert(1)"><script>alert(2)</script>`;
    supabase.oauth.getAuthorizationDetails.mockResolvedValue(details({ name }));
    const html = await render({ authorization_id: ID });
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&lt;script&gt;");
    expect(html).toContain("Cho phép");
  });

  it("shows the app's name and where the browser goes, with Allow and Deny", async () => {
    const html = await render({ authorization_id: ID });
    expect(html).toContain("Claude Code");
    expect(html).toContain("localhost:53682");
    expect(html).toContain("Cho phép");
    expect(html).toContain("Từ chối");
    expect(html).toContain("tự đặt");
  });

  it("reads the details exactly once, and does not approve or deny anything", async () => {
    await render({ authorization_id: ID });
    expect(supabase.oauth.getAuthorizationDetails).toHaveBeenCalledExactlyOnceWith(ID);
    expect(supabase.oauth.approveAuthorization).not.toHaveBeenCalled();
    expect(supabase.oauth.denyAuthorization).not.toHaveBeenCalled();
  });

  it("shows the Google button to a logged-out visitor, coming back to the same request", async () => {
    supabase.user = null;
    const html = await render({ authorization_id: ID });
    expect(html).toContain("Continue with Google");
    expect(html).toContain(`data-next="/oauth/consent?authorization_id=${ID}"`);
    expect(oauthCalls()).toBe(0);
  });

  it("refuses a user who is not the admin, with no Allow button and no OAuth call", async () => {
    supabase.user = { email: "someone.else@example.com" };
    const html = await render({ authorization_id: ID });
    expect(html).toContain("không có quyền");
    expect(html).not.toContain("Cho phép</button>");
    expect(html).not.toContain("Từ chối");
    expect(oauthCalls()).toBe(0);
  });

  it.each([
    ["no id", {}],
    ["an id given twice", { authorization_id: ["a", "b"] }],
    ["a path as the id", { authorization_id: "../../etc" }],
    ["an empty id", { authorization_id: "" }],
  ])("shows the short error for %s, to anybody, with no OAuth call", async (_name, query) => {
    for (const user of [null, { email: ADMIN }, { email: "someone.else@example.com" }]) {
      supabase.user = user;
      const html = await render(query);
      expect(html).toContain("Yêu cầu này không dùng được");
      expect(html).not.toContain("Continue with Google");
    }
    expect(oauthCalls()).toBe(0);
  });

  it("shows the same error for a request that is used, expired or unknown", async () => {
    supabase.oauth.getAuthorizationDetails.mockResolvedValue({
      data: null,
      error: { name: "AuthApiError", status: 400, code: "oauth_authorization_used" },
    });
    expect(await render({ authorization_id: ID })).toContain("Yêu cầu này không dùng được");
  });

  it("says so when the login server cannot be reached", async () => {
    supabase.oauth.getAuthorizationDetails.mockResolvedValue({
      data: null,
      error: { name: "AuthRetryableFetchError", status: 0 },
    });
    expect(await render({ authorization_id: ID })).toContain("Chưa kết nối được");
  });

  it("for an app allowed before, shows Continue as a link and no Allow, and does not print the code", async () => {
    supabase.oauth.getAuthorizationDetails.mockResolvedValue({
      data: { redirect_url: "http://localhost:53682/callback?code=secret-code&state=s" },
      error: null,
    });
    const html = await render({ authorization_id: ID });
    expect(html).toContain("Tiếp tục");
    expect(html).toContain(`href="http://localhost:53682/callback?code=secret-code&amp;state=s"`);
    expect(html).not.toContain("Cho phép</button>");
    // The address is shown without its query, where the code is.
    expect(html).toContain("http://localhost:53682/callback</p>");
    expect(html.split("secret-code").length - 1).toBe(1);
  });

  it("does not offer a Continue link to an address that is not http or https", async () => {
    supabase.oauth.getAuthorizationDetails.mockResolvedValue({
      data: { redirect_url: "javascript:alert(1)" },
      error: null,
    });
    const html = await render({ authorization_id: ID });
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("Tiếp tục");
  });

  it("does not offer Allow for an app whose address is not http or https", async () => {
    supabase.oauth.getAuthorizationDetails.mockResolvedValue(
      details({ redirect_uri: "vscode://callback" }),
    );
    const html = await render({ authorization_id: ID });
    expect(html).not.toContain("Từ chối");
    expect(html).toContain("không phải http hay https");
  });
});
