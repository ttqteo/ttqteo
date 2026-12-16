import { describe, expect, it } from "vitest";
import { authCallbackUrl, httpUrl, siteUrl } from "@/lib/site-path";

const ORIGIN = "https://ttqteo.dev";
const ADMIN = `${ORIGIN}/admin`;

describe("siteUrl", () => {
  it("keeps a path on this site, with its query and hash", () => {
    expect(siteUrl("/admin", ORIGIN).href).toBe(ADMIN);
    expect(siteUrl("/oauth/consent?authorization_id=x", ORIGIN).href).toBe(
      `${ORIGIN}/oauth/consent?authorization_id=x`,
    );
    expect(siteUrl("/admin/edit/1#top", ORIGIN).href).toBe(`${ORIGIN}/admin/edit/1#top`);
  });

  it("keeps the port of a local site", () => {
    expect(siteUrl("/admin", "http://localhost:3000").href).toBe("http://localhost:3000/admin");
  });

  it.each([
    ["an address with no slash in front", "@evil.example"],
    ["a protocol-relative address", "//evil.example"],
    ["a backslash that the URL parser reads as a slash", "/\\evil.example"],
    ["a full address of another site", "https://evil.example"],
    ["a full address of this site", `${ORIGIN}/admin`],
    ["a tab that the URL parser drops, which leaves //", "/\t/evil.example"],
    ["a newline that the URL parser drops, which leaves //", "/\n/evil.example"],
    ["a script address", "javascript:alert(1)"],
    ["an empty value", ""],
    ["a missing value", null],
    ["an undefined value", undefined],
  ])("sends %s to /admin", (_name, next) => {
    expect(siteUrl(next, ORIGIN).href).toBe(ADMIN);
  });

  it("always stays on the origin it was given", () => {
    for (const next of ["/a", "//b.example/a", "/\\c.example", "/\t/d.example", "@e.example"]) {
      expect(siteUrl(next, ORIGIN).origin).toBe(ORIGIN);
    }
  });
});

describe("authCallbackUrl", () => {
  it("is the plain callback address without a next, as the login button always sent", () => {
    expect(authCallbackUrl(ORIGIN)).toBe("https://ttqteo.dev/auth/callback");
  });

  it("carries next, encoded, so its own query survives", () => {
    const url = new URL(authCallbackUrl(ORIGIN, "/oauth/consent?authorization_id=abc-1"));
    expect(url.pathname).toBe("/auth/callback");
    expect(url.searchParams.get("next")).toBe("/oauth/consent?authorization_id=abc-1");
    expect(url.search).toBe("?next=%2Foauth%2Fconsent%3Fauthorization_id%3Dabc-1");
  });
});

describe("httpUrl", () => {
  it("follows http and https addresses", () => {
    expect(httpUrl("http://localhost:53682/callback?code=c&state=s")).toBe(
      "http://localhost:53682/callback?code=c&state=s",
    );
    expect(httpUrl("https://app.example/cb")).toBe("https://app.example/cb");
  });

  it.each([
    ["a script address", "javascript:alert(1)"],
    ["a data address", "data:text/html,<script>alert(1)</script>"],
    ["a custom scheme", "vscode://callback?code=c"],
    ["a file address", "file:///etc/passwd"],
    ["a relative address", "/callback"],
    ["an empty value", ""],
    ["a missing value", undefined],
    ["a value that is not text", 42],
  ])("refuses %s", (_name, value) => {
    expect(httpUrl(value)).toBeNull();
  });

});
