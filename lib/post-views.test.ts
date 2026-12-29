import { describe, expect, it } from "vitest";
import { toViewSource, viewSourceOf } from "@/lib/post-views";

const from = (referrer: string) => viewSourceOf(referrer, "ttqteo.dev");

describe("viewSourceOf", () => {
  it("is direct when the browser names no page, or none that can be read", () => {
    expect(from("")).toBe("direct");
    expect(from("not a url")).toBe("direct");
  });

  it("is site for a page of this site, with www or without", () => {
    expect(from("https://ttqteo.dev/blog")).toBe("site");
    expect(from("https://www.ttqteo.dev/")).toBe("site");
  });

  it("knows search engines in every country", () => {
    for (const url of [
      "https://www.google.com/",
      "https://www.google.com.vn/",
      "https://www.bing.com/search?q=x",
      "https://duckduckgo.com/",
      "https://coccoc.com/search",
    ]) {
      expect(from(url), url).toBe("search");
    }
  });

  it("knows AI chats, and does not take Gemini for Google search", () => {
    for (const url of [
      "https://chatgpt.com/",
      "https://claude.ai/",
      "https://gemini.google.com/app",
      "https://www.perplexity.ai/",
    ]) {
      expect(from(url), url).toBe("ai");
    }
  });

  it("knows social sites and the short addresses they link through", () => {
    for (const url of [
      "https://l.facebook.com/l.php?u=x",
      "https://m.facebook.com/",
      "https://www.linkedin.com/feed/",
      "https://lnkd.in/abc",
      "https://t.co/abc",
      "https://x.com/",
      "https://www.reddit.com/r/java",
    ]) {
      expect(from(url), url).toBe("social");
    }
  });

  it("knows GitHub", () => {
    expect(from("https://github.com/ttqteo")).toBe("github");
  });

  it("matches whole names, so a site that ends in the same letters is other", () => {
    expect(from("https://netflix.com/")).toBe("other");
    expect(from("https://notgithub.com/")).toBe("other");
    expect(from("https://google.evil.example/")).toBe("other");
    expect(from("https://viblo.asia/p/1")).toBe("other");
  });
});

describe("toViewSource", () => {
  it("keeps a known source and turns anything else into other", () => {
    expect(toViewSource("ai")).toBe("ai");
    expect(toViewSource("nonsense")).toBe("other");
    expect(toViewSource(undefined)).toBe("other");
    expect(toViewSource({})).toBe("other");
  });
});
