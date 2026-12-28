import { describe, expect, it } from "vitest";
import {
  HTML_PAGE_HEADERS,
  HTML_POST_MAX_BYTES,
  HTML_POST_SANDBOX,
  htmlPostBytes,
  rawHtmlPath,
  toPostFormat,
} from "@/lib/html-post";

describe("toPostFormat", () => {
  it("is html only for the exact word html", () => {
    expect(toPostFormat("html")).toBe("html");
    for (const other of ["normal", "HTML", "", undefined, null, 1, {}]) {
      expect(toPostFormat(other)).toBe("normal");
    }
  });
});

describe("the sandbox and the headers", () => {
  it("lists exactly what the spec allows", () => {
    expect(HTML_POST_SANDBOX.split(" ")).toEqual([
      "allow-scripts",
      "allow-forms",
      "allow-modals",
      "allow-popups",
      "allow-popups-to-escape-sandbox",
      "allow-top-navigation-by-user-activation",
    ]);
  });

  it("sends the same list in the CSP header, and lets only the site frame it", () => {
    const csp = HTML_PAGE_HEADERS["Content-Security-Policy"];
    const directives = csp.split(";").map((d) => d.trim());
    expect(directives).toContain(`sandbox ${HTML_POST_SANDBOX}`);
    expect(directives).toContain("frame-ancestors 'self'");
  });

  it("says html in utf-8, no sniffing and no indexing", () => {
    expect(HTML_PAGE_HEADERS["Content-Type"]).toBe("text/html; charset=utf-8");
    expect(HTML_PAGE_HEADERS["X-Content-Type-Options"]).toBe("nosniff");
    expect(HTML_PAGE_HEADERS["X-Robots-Tag"]).toBe("noindex");
  });
});

describe("the size limit", () => {
  it("is 2 MiB of UTF-8 text", () => {
    expect(HTML_POST_MAX_BYTES).toBe(2 * 1024 * 1024);
    expect(htmlPostBytes("")).toBe(0);
    expect(htmlPostBytes("abc")).toBe(3);
    expect(htmlPostBytes("đ")).toBe(2);
    expect(htmlPostBytes("ệ")).toBe(3);
    expect(htmlPostBytes("😀")).toBe(4);
  });
});

describe("rawHtmlPath", () => {
  it("keeps the slashes and encodes each part", () => {
    expect(rawHtmlPath("2026/12/27/hello")).toBe("/raw/2026/12/27/hello");
    expect(rawHtmlPath("a b/c?d#e")).toBe("/raw/a%20b/c%3Fd%23e");
    expect(rawHtmlPath("bài")).toBe("/raw/b%C3%A0i");
  });
});
