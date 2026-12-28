// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { youtubeEmbedSrc } from "@/lib/youtube";
import { markdownToPostHtml } from "./markdown-to-post-html";
import { stripPrivateNotes } from "./private-note";
import {
  applyReplacements,
  blocksWithoutMarkdown,
  findUnsafe,
  isAllowedImageUrl,
  isAllowedLinkUrl,
  replaceExactly,
  urlScheme,
} from "./stored-html";

// parse5 7's writer overflowed the stack on a deep enough post. parse5 8 uses a loop, so
// no real post does it any more. The guard stays for a writer that throws, and the test
// below makes it throw.
const writer = vi.hoisted(() => ({ overflow: false }));
vi.mock("parse5", async (importOriginal) => {
  const actual = await importOriginal<typeof import("parse5")>();
  return {
    ...actual,
    serialize: (...args: Parameters<typeof actual.serialize>) => {
      if (writer.overflow) throw new RangeError("Maximum call stack size exceeded");
      return actual.serialize(...args);
    },
  };
});

const POST = '<p>one</p><p>two</p>';

/** The result of replacing `<p>two</p>` with `html` in a small post. */
function put(html: string) {
  return applyReplacements(POST, [{ old_text: "<p>two</p>", new_text: html }]);
}

function refused(html: string): string {
  const result = put(html);
  if (result.ok) throw new Error(`was not refused: ${html}`);
  return result.error;
}

const BOOKMARK =
  '<a class="link-card" href="https://example.com/post" target="_blank" rel="noopener noreferrer" ' +
  'data-link-card="bookmark" data-url="https://example.com/post" data-title="T" ' +
  'data-image="https://example.com/i.png" data-favicon="https://example.com/f.ico">' +
  '<span class="link-card-body"><span class="link-card-title">T</span><span class="link-card-meta">' +
  '<img class="link-card-favicon" src="https://example.com/f.ico" alt="">' +
  '<span class="link-card-url">https://example.com/post</span></span></span>' +
  '<img class="link-card-thumb" src="https://example.com/i.png" alt="" loading="lazy"></a>';

const EMBED_SRC = youtubeEmbedSrc("dQw4w9WgXcQ", 30);
const EMBED =
  '<div class="link-card-embed" data-link-card="embed" ' +
  'data-url="https://www.youtube.com/watch?v=dQw4w9WgXcQ&amp;t=30" data-embed-src="' +
  EMBED_SRC +
  '"><iframe src="' +
  EMBED_SRC +
  '" title="Video" loading="lazy" frameborder="0" referrerpolicy="strict-origin-when-cross-origin" ' +
  'allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" ' +
  'allowfullscreen="true"></iframe></div>';

const NOTE = '<aside class="private-note" data-private-note=""><p>secret</p></aside>';

const LEGACY_EMBED =
  '<div data-youtube-id="dQw4w9WgXcQ" data-start="30"><iframe src="' + EMBED_SRC + '"></iframe></div>';

describe("without a DOM", () => {
  it("runs in a plain Node process", () => {
    expect(typeof document).toBe("undefined");
    expect(typeof window).toBe("undefined");
    expect(markdownToPostHtml("# Title\n\ntext").html).toBe("<h1>Title</h1><p>text</p>");
    expect(put("<p>three</p>")).toEqual({ ok: true, html: "<p>one</p><p>three</p>" });
    expect(blocksWithoutMarkdown(NOTE)).toEqual(["private note"]);
  });
});

describe("applyReplacements", () => {
  it("replaces text that occurs once", () => {
    expect(applyReplacements("<p>Hello world</p>", [{ old_text: "world", new_text: "there" }])).toEqual({
      ok: true,
      html: "<p>Hello there</p>",
    });
  });

  it("changes nothing for an empty list of replacements", () => {
    const odd = "<p>a<b>old";
    expect(applyReplacements(odd, [])).toEqual({ ok: true, html: odd });
  });

  it("applies the replacements in order, each on the result of the one before", () => {
    const result = applyReplacements("<p>a</p>", [
      { old_text: "<p>a</p>", new_text: "<p>b</p>" },
      { old_text: "<p>b</p>", new_text: "<p>c</p>" },
    ]);
    expect(result).toEqual({ ok: true, html: "<p>c</p>" });
  });

  it("lets a later replacement find text that an earlier one wrote", () => {
    const result = applyReplacements("<p>x</p>", [
      { old_text: "x", new_text: "needle" },
      { old_text: "needle", new_text: "found" },
    ]);
    expect(result).toEqual({ ok: true, html: "<p>found</p>" });
  });

  it("says which replacement did not find its text", () => {
    const result = applyReplacements(POST, [
      { old_text: "one", new_text: "1" },
      { old_text: "missing text", new_text: "x" },
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/Replacement 2/);
      expect(result.error).toMatch(/not found/);
      expect(result.error).toContain("missing text");
    }
  });

  it("says which replacement found its text twice", () => {
    const result = applyReplacements("<p>cat</p><p>cat</p>", [
      { old_text: "<p>", new_text: "<p>" },
      { old_text: "cat", new_text: "dog" },
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/Replacement 1.*2 times/);
  });

  it("counts two occurrences that overlap as two", () => {
    const result = applyReplacements("<p>aaa</p>", [{ old_text: "aa", new_text: "b" }]);
    expect(result.ok).toBe(false);
  });

  it("sees the text an earlier replacement wrote when it counts", () => {
    const result = applyReplacements("<p>a</p>", [
      { old_text: "a", new_text: "bb" },
      { old_text: "b", new_text: "c" },
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/Replacement 2.*2 times/);
  });

  it("replaceExactly counts the same way, and neither checks nor rewrites the HTML", () => {
    const page = "<!doctype html>\r\n<p>open<script>x</script>";
    expect(replaceExactly(page, [{ old_text: "x", new_text: "$&<iframe src=y></iframe>" }])).toEqual({
      ok: true,
      html: "<!doctype html>\r\n<p>open<script>$&<iframe src=y></iframe></script>",
    });
    const twice = replaceExactly(page, [{ old_text: "script", new_text: "b" }]);
    expect(twice.ok).toBe(false);
    if (!twice.ok) expect(twice.error).toMatch(/Replacement 1.*2 times/);
  });

  it("returns no HTML when one replacement fails, even after others worked", () => {
    const result = applyReplacements(POST, [
      { old_text: "one", new_text: "1" },
      { old_text: "nowhere", new_text: "x" },
    ]);
    expect(result).toEqual({ ok: false, error: expect.any(String) });
    expect("html" in result).toBe(false);
  });

  it("refuses an old text that is empty", () => {
    const result = applyReplacements(POST, [{ old_text: "", new_text: "x" }]);
    expect(result.ok).toBe(false);
  });

  it("takes new text literally, with no replacement patterns in it", () => {
    const result = applyReplacements("<p>a</p>", [{ old_text: "a", new_text: "$& $1 $$ $`" }]);
    expect(result).toEqual({ ok: true, html: "<p>$&amp; $1 $$ $`</p>" });
  });

  it("writes the HTML back as the parser does, so an open tag comes out closed", () => {
    expect(put("<p>two <strong>bold")).toEqual({
      ok: true,
      html: "<p>one</p><p>two <strong>bold</strong></p>",
    });
  });

  it("closes an open private note at the end of the post", () => {
    const result = applyReplacements("<p>a</p>", [
      { old_text: "<p>a</p>", new_text: '<aside data-private-note=""><p>note' },
    ]);
    expect(result).toEqual({
      ok: true,
      html: '<aside data-private-note=""><p>note</p></aside>',
    });
  });

  it("keeps text that was written with entities", () => {
    expect(put("<p>a &lt; b &amp; c</p>")).toEqual({
      ok: true,
      html: "<p>one</p><p>a &lt; b &amp; c</p>",
    });
  });

  it("leaves a code block that only shows HTML as text", () => {
    const shown = "<pre><code>&lt;script&gt;alert(1)&lt;/script&gt; &lt;aside data-private-note&gt;</code></pre>";
    expect(put(shown)).toEqual({ ok: true, html: `<p>one</p>${shown}` });
  });

  it("reports a post that is nested too deeply to write back, and does not throw", () => {
    writer.overflow = true;
    try {
      const result = applyReplacements("<p>a</p>", [{ old_text: "a", new_text: "b" }]);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/nested too deeply/);
    } finally {
      writer.overflow = false;
    }
    // Nothing was kept from the failed edit: the same edit works once the writer does.
    expect(applyReplacements("<p>a</p>", [{ old_text: "a", new_text: "b" }])).toEqual({
      ok: true,
      html: "<p>b</p>",
    });
  });
});

describe("what a replacement may not add", () => {
  it.each([
    ["a script", "<script>alert(1)</script>", /<script>/],
    ["a script with a source", '<script src="https://evil.test/x.js"></script>', /<script>/],
    ["an inline event handler", '<img src="/a.png" onerror="alert(1)">', /onerror/],
    ["an event handler in capitals", '<p ONCLICK="alert(1)">x</p>', /onclick/],
    ["a javascript link", '<a href="javascript:alert(1)">x</a>', /javascript:/],
    ["a javascript link in mixed case", '<a href="JaVaScRiPt:alert(1)">x</a>', /javascript:/],
    ["a javascript link with a tab", '<a href="java&#x09;script:alert(1)">x</a>', /javascript:/],
    ["a javascript link with a newline", '<a href="java&#10;script:alert(1)">x</a>', /javascript:/],
    ["a javascript link with named entities", '<a href="java&Tab;script&colon;alert(1)">x</a>', /javascript:/],
    ["a javascript link with a numeric entity", '<a href="&#106;avascript:alert(1)">x</a>', /javascript:/],
    ["a javascript link with leading spaces", '<a href="  javascript:alert(1)">x</a>', /javascript:/],
    ["a javascript link with a control character", '<a href="&#1;javascript:alert(1)">x</a>', /javascript:/],
    ["a data link", '<a href="data:text/html;base64,PHNjcmlwdD4=">x</a>', /data:/],
    ["a data image", '<img src="data:image/svg+xml;base64,AAAA">', /data:/],
    ["a data link in capitals", '<a href="DATA:text/html,x">x</a>', /data:/],
    ["a vbscript link", '<a href="vbscript:msgbox(1)">x</a>', /vbscript:/],
    ["a comment", "<p>x</p><!-- hidden -->", /comment/],
    ["a comment with a private note in it", "<!-- <aside data-private-note> -->", /comment/],
    ["an iframe from another site", '<iframe src="https://evil.test/x"></iframe>', /iframe/],
    ["an iframe with a javascript source", '<iframe src="javascript:alert(1)"></iframe>', /javascript:/],
    ["a YouTube iframe that is not the no-cookie form", '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>', /iframe/],
    ["an iframe with a look-alike host", '<iframe src="https://www.youtube-nocookie.com.evil.test/embed/dQw4w9WgXcQ"></iframe>', /iframe/],
    ["an iframe with text in it", `<iframe src="${EMBED_SRC}">&lt;/aside&gt;</iframe>`, /iframe/],
    ["a style tag", "<style>p{display:none}</style>", /<style>/],
    ["a form", '<form action="https://evil.test"><input name="a"></form>', /<form>/],
    ["an svg", "<svg onload=alert(1)></svg>", /<svg>/],
    ["an object", '<object data="x"></object>', /<object>/],
    ["a base tag", '<base href="https://evil.test/">', /<base>/],
    ["a meta tag", '<meta http-equiv="refresh" content="0;url=https://evil.test">', /<meta>/],
    ["a template", "<template><p>x</p></template>", /<template>/],
    ["a tag the editor does not write", "<b>bold</b>", /<b>/],
    ["a style attribute", '<p style="color:red">x</p>', /style attribute/],
    ["a style attribute on a table that is more than a width", '<table style="background:url(x)"><tbody><tr><td><p>x</p></td></tr></tbody></table>', /style attribute/],
    ["an id", '<p id="x">x</p>', /id attribute/],
    ["a srcset", '<img src="/a.png" srcset="https://evil.test/a.png 2x">', /srcset/],
    ["a formaction", '<a href="/x" formaction="javascript:alert(1)">x</a>', /formaction/],
    ["a stray aside", "<aside><p>x</p></aside>", /aside/],
    ["a javascript link in a card's data", '<a data-link-card="bookmark" data-url="javascript:alert(1)" href="/x">x</a>', /javascript:/],
    ["a javascript link in a card's image", '<div data-link-card="embed" data-image="javascript:alert(1)"></div>', /javascript:/],
  ])("refuses %s, and names it", (_name, html, named) => {
    expect(refused(html)).toMatch(named);
  });

  // The scanner that cuts private notes reads the raw string, so an aside inside an
  // attribute could end a note early and leak the rest of it. parse5 8 writes `<` in an
  // attribute as `&lt;`, so what is stored no longer has it.
  it.each([
    ["</aside>", '<img src="/a.png" alt="</aside>">'],
    ["<aside", '<img src="/a.png" alt="<aside data-private-note>">'],
    ["</aside> written as entities", '<img src="/a.png" alt="&lt;/aside&gt;">'],
    ["</aside> in a card", '<div data-link-card="embed" data-title="</aside>"></div>'],
  ])("stores %s in an attribute escaped, so a private note is still cut whole", (_name, html) => {
    const before = '<p>a</p><aside data-private-note=""><p>two</p><p>secret</p></aside><p>b</p>';
    const inside = applyReplacements(before, [{ old_text: "<p>two</p>", new_text: html }]);
    if (!inside.ok) throw new Error(inside.error);
    expect(inside.html.match(/<\/?aside\b/gi)).toHaveLength(2);
    expect(stripPrivateNotes(inside.html)).toBe("<p>a</p><p>b</p>");

    const outside = applyReplacements(before, [{ old_text: "<p>a</p>", new_text: html }]);
    if (!outside.ok) throw new Error(outside.error);
    expect(stripPrivateNotes(outside.html)).not.toMatch(/secret/);
    expect(stripPrivateNotes(outside.html)).toMatch(/<p>b<\/p>$/);
  });

  it.each(['<img src="/a.png" alt="</aside>">', '<img src="/a.png" alt="<aside data-private-note>">'])(
    "still names a raw aside in an attribute of a string that is stored as it is: %s",
    (html) => {
      expect(findUnsafe(html).join()).toMatch(/<aside or <\/aside inside an attribute value/);
    },
  );

  it("refuses several and names each", () => {
    const error = refused('<script>x</script><a href="javascript:y" onclick="z">l</a>');
    expect(error).toMatch(/<script>/);
    expect(error).toMatch(/javascript:/);
    expect(error).toMatch(/onclick/);
    expect(error).toMatch(/Nothing was changed/);
  });

  it("refuses a replacement that is only unsafe in its place", () => {
    const link =
      '<p><a target="_blank" rel="noopener noreferrer" href="https://example.com/x">link</a></p>';
    expect(applyReplacements(link, [{ old_text: "https://example.com/x", new_text: "https://other.test/y" }]).ok).toBe(true);
    const result = applyReplacements(link, [{ old_text: "https://", new_text: "javascript:" }]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/javascript:/);
  });

  it("refuses an edit that joins two pieces into a javascript link", () => {
    const result = applyReplacements('<p><a href="java">x</a></p>', [
      { old_text: 'href="java"', new_text: 'href="java&#x09;script:alert(1)"' },
    ]);
    expect(result.ok).toBe(false);
  });

  it("refuses a javascript link made by two replacements, each harmless alone", () => {
    const result = applyReplacements('<p><a href="https://example.com">x</a></p>', [
      { old_text: "https:", new_text: "javascript:" },
      { old_text: "//example.com", new_text: "alert(1)" },
    ]);
    expect(result.ok).toBe(false);
  });

  it("refuses </aside> that would close a private note early", () => {
    const html = `<p>x</p>${NOTE}`;
    const result = applyReplacements(html, [
      { old_text: "<p>secret</p>", new_text: '<p title="</aside>">secret</p>' },
    ]);
    expect(result.ok).toBe(false);
  });

  it("accepts text that only talks about an aside", () => {
    expect(put("<p>the &lt;aside&gt; and &lt;/aside&gt; tags</p>").ok).toBe(true);
    expect(put('<img src="/a.png" alt="&amp;lt;/aside&amp;gt;">').ok).toBe(true);
  });
});

describe("what a replacement may add", () => {
  it.each([
    ["text", "<p>plain</p>"],
    ["marks", "<p><strong>b</strong> <em>i</em> <s>s</s> <u>u</u> <code>c</code></p>"],
    ["a link", '<p><a target="_blank" rel="noopener noreferrer" class="underline" href="https://example.com/?a=1&amp;b=2">l</a></p>'],
    ["a mail link", '<p><a href="mailto:me@example.com">m</a> <a href="tel:+84123">t</a></p>'],
    ["a path link and an anchor", '<p><a href="/blog/x">p</a> <a href="#top">a</a> <a href="../up">u</a></p>'],
    ["headings", "<h1>a</h1><h2>b</h2><h3>c</h3>"],
    ["lists", '<ul><li><p>a</p><ol start="3"><li><p>b</p></li></ol></li></ul>'],
    ["a quote", "<blockquote><p>q</p></blockquote><hr>"],
    ["a code block", '<pre><code class="language-ts">a &lt; b</code></pre>'],
    ["an image", '<img class="rounded-lg border my-4" src="https://example.com/a.png" alt="a" title="t">'],
    ["a callout", '<div class="callout callout-tip" data-callout="tip"><p>x</p></div>'],
    [
      "a table",
      '<div class="tableWrapper"><table style="min-width: 25px;"><colgroup><col style="min-width: 25px;"></colgroup><tbody><tr><th colspan="1" rowspan="1"><p>h</p></th></tr></tbody></table></div>',
    ],
    ["a private note", NOTE],
    ["a bookmark card", BOOKMARK],
    ["a YouTube embed in the form lib/youtube.ts writes", EMBED],
    ["a YouTube embed with no start", EMBED.replaceAll("?start=30", "")],
    ["the first form of an embed card", LEGACY_EMBED],
    ["a line break", "<p>a<br>b</p>"],
  ])("accepts %s", (_name, html) => {
    expect(put(html).ok).toBe(true);
  });

  it("accepts everything the converter writes", () => {
    const { html } = markdownToPostHtml(
      "# T\n\n- a\n  - b\n\n> [!NOTE]\n> x\n\n| a |\n|---|\n| 1 |\n\n```js\nx\n```\n\n![i](/i.png)\n\n[l](https://example.com)",
    );
    expect(put(html).ok).toBe(true);
    expect(findUnsafe(html)).toEqual([]);
  });

  it("writes what the converter wrote back with no change", () => {
    const { html } = markdownToPostHtml(
      "# T\n\n- a\n  - b\n\n> [!NOTE]\n> x\n\n| a |\n|---|\n| 1 |\n\n```js\nx < y\n```\n\n![i](/i.png)\n\n[l](https://example.com)",
    );
    const result = applyReplacements(html, [{ old_text: "<h1>T</h1>", new_text: "<h1>T</h1>" }]);
    expect(result).toEqual({ ok: true, html });
  });
});

describe("what an old post already had", () => {
  const OLD = `<p>one</p><b>old</b><p>two</p>`;

  it("does not block an edit somewhere else", () => {
    const result = applyReplacements(OLD, [{ old_text: "one", new_text: "1" }]);
    expect(result).toEqual({ ok: true, html: "<p>1</p><b>old</b><p>two</p>" });
  });

  it("blocks a second one of the same kind", () => {
    const result = applyReplacements(OLD, [{ old_text: "<p>two</p>", new_text: "<p>two</p><b>new</b>" }]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/<b>/);
  });

  it("lets the old one be moved or edited", () => {
    const result = applyReplacements(OLD, [
      { old_text: "<b>old</b>", new_text: "" },
      { old_text: "<p>two</p>", new_text: "<p>two</p><b>old, edited</b>" },
    ]);
    expect(result).toEqual({ ok: true, html: "<p>one</p><p>two</p><b>old, edited</b>" });
  });

  it("blocks another kind of odd tag", () => {
    expect(applyReplacements(OLD, [{ old_text: "<p>two</p>", new_text: "<i>x</i>" }]).ok).toBe(false);
  });

  it("does not block an old javascript link, and blocks a new one", () => {
    const old = '<p><a href="javascript:old()">a</a></p><p>x</p>';
    expect(applyReplacements(old, [{ old_text: "<p>x</p>", new_text: "<p>y</p>" }]).ok).toBe(true);
    expect(applyReplacements(old, [{ old_text: "<p>x</p>", new_text: '<p><a href="javascript:new()">b</a></p>' }]).ok).toBe(false);
  });

  it("does not block an old foreign iframe and blocks a second one", () => {
    const old = '<iframe src="https://old.example/x"></iframe><p>x</p>';
    expect(applyReplacements(old, [{ old_text: "<p>x</p>", new_text: "<p>y</p>" }]).ok).toBe(true);
    const twice = applyReplacements(old, [
      { old_text: "<p>x</p>", new_text: '<iframe src="https://old.example/x"></iframe>' },
    ]);
    expect(twice.ok).toBe(false);
  });

  it("lets an existing link card and private note be edited and moved", () => {
    const post = `<p>a</p>${BOOKMARK}${EMBED}${NOTE}<p>z</p>`;
    const result = applyReplacements(post, [
      { old_text: "<p>secret</p>", new_text: "<p>secret, edited</p>" },
      { old_text: BOOKMARK, new_text: "" },
      { old_text: "<p>z</p>", new_text: `<p>z</p>${BOOKMARK}` },
      { old_text: "data-title=\"T\"", new_text: 'data-title="New title"' },
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(blocksWithoutMarkdown(result.html)).toEqual(["link card", "private note", "link card"]);
      expect(result.html).toContain("secret, edited");
    }
  });

  it("does not block a private note that is already there when its text is edited", () => {
    const result = applyReplacements(NOTE, [{ old_text: "secret", new_text: "other" }]);
    expect(result.ok).toBe(true);
  });

  it("does not block an old </aside> in an attribute, and blocks another", () => {
    const old = '<p title="</aside>">x</p><p>y</p>';
    expect(applyReplacements(old, [{ old_text: "<p>y</p>", new_text: "<p>z</p>" }]).ok).toBe(true);
    expect(
      applyReplacements(old, [{ old_text: "<p>y</p>", new_text: '<p title="</aside>">z</p>' }]).ok,
    ).toBe(false);
  });
});

describe("findUnsafe", () => {
  it("finds nothing in what the editor writes", () => {
    expect(findUnsafe(`${BOOKMARK}${EMBED}${NOTE}${LEGACY_EMBED}<p>text</p>`)).toEqual([]);
  });

  it("names what is added over the HTML before", () => {
    expect(findUnsafe("<p>a</p><b>x</b>", "<p>a</p>")).toEqual(["a <b> tag"]);
    expect(findUnsafe("<p>a</p><b>x</b>", "<b>old</b>")).toEqual([]);
  });

  it("does not take text that looks like a tag for a tag", () => {
    expect(findUnsafe("<p>&lt;script&gt;alert(1)&lt;/script&gt; and &lt;aside&gt;</p>")).toEqual([]);
  });
});

describe("blocksWithoutMarkdown", () => {
  it("finds nothing in a plain post", () => {
    expect(blocksWithoutMarkdown("<h1>T</h1><p>text <a href=\"/x\">link</a></p>")).toEqual([]);
  });

  it("finds a bookmark card", () => {
    expect(blocksWithoutMarkdown(`<p>a</p>${BOOKMARK}`)).toEqual(["link card"]);
  });

  it("finds an embed card", () => {
    expect(blocksWithoutMarkdown(EMBED)).toEqual(["link card"]);
  });

  it("finds the first form of an embed card", () => {
    expect(blocksWithoutMarkdown(LEGACY_EMBED)).toEqual(["link card"]);
  });

  it("finds a private note", () => {
    expect(blocksWithoutMarkdown(NOTE)).toEqual(["private note"]);
  });

  it("finds each one, in document order", () => {
    expect(blocksWithoutMarkdown(`${NOTE}<p>x</p>${BOOKMARK}${NOTE}${EMBED}${LEGACY_EMBED}`)).toEqual([
      "private note",
      "link card",
      "private note",
      "link card",
      "link card",
    ]);
  });

  it("finds a card inside a private note and inside a callout", () => {
    const html =
      `<aside class="private-note" data-private-note="">${BOOKMARK}</aside>` +
      `<div class="callout callout-note" data-callout="note">${EMBED}</div>`;
    expect(blocksWithoutMarkdown(html)).toEqual(["private note", "link card", "link card"]);
  });

  it("finds a private note whose attribute has a value or capitals", () => {
    expect(blocksWithoutMarkdown('<ASIDE DATA-PRIVATE-NOTE="yes"><p>x</p></ASIDE>')).toEqual(["private note"]);
  });

  it("finds nothing in a code block that only shows such HTML", () => {
    const shown =
      "<pre><code class=\"language-html\">" +
      "&lt;aside data-private-note&gt;secret&lt;/aside&gt;\n" +
      '&lt;a data-link-card="bookmark" href="/x"&gt;card&lt;/a&gt;\n' +
      '&lt;div data-link-card="embed"&gt;&lt;/div&gt;\n' +
      '&lt;div data-youtube-id="dQw4w9WgXcQ"&gt;&lt;/div&gt;' +
      "</code></pre>";
    expect(blocksWithoutMarkdown(shown)).toEqual([]);
  });

  it("does not take an aside that is not a private note, or a plain div, for either", () => {
    expect(blocksWithoutMarkdown("<aside><p>x</p></aside><div><p>y</p></div>")).toEqual([]);
  });

  it("finds nothing in a post that came from Markdown", () => {
    const { html } = markdownToPostHtml("# T\n\n```html\n<aside data-private-note>x</aside>\n```\n\n> [!NOTE]\n> y");
    expect(blocksWithoutMarkdown(html)).toEqual([]);
  });
});

describe("links", () => {
  it.each([
    ["https://example.com", "https"],
    ["HTTP://EXAMPLE.COM", "http"],
    ["mailto:a@b.c", "mailto"],
    ["JaVaScRiPt:alert(1)", "javascript"],
    ["  javascript:alert(1)", "javascript"],
    ["java\tscript:alert(1)", "javascript"],
    ["java\nscript:alert(1)", "javascript"],
    ["data:text/html,x", "data"],
    ["/path", null],
    ["#anchor", null],
    ["a/b:c", null],
    ["./x:y", null],
    ["?q=a:b", null],
    ["", null],
  ])("reads the scheme of %j as %s", (url, scheme) => {
    expect(urlScheme(url)).toBe(scheme);
  });

  it.each([
    ["https://example.com", true],
    ["http://example.com", true],
    ["mailto:a@b.c", true],
    ["tel:+84123", true],
    ["/path", true],
    ["../path", true],
    ["path/x.html", true],
    ["#anchor", true],
    ["?q=1", true],
    ["javascript:alert(1)", false],
    ["data:text/html,x", false],
    ["ftp://example.com", false],
    ["file:///x", false],
    ["//host/x", false],
    ["/\\host/x", false],
    ["", false],
    ["   ", false],
  ])("decides on the link %j: %s", (url, allowed) => {
    expect(isAllowedLinkUrl(url)).toBe(allowed);
  });

  it.each([
    ["https://example.com/a.png", true],
    ["http://example.com/a.png", true],
    ["/img/a.png", true],
    ["a.png", true],
    ["mailto:a@b.c", false],
    ["tel:+84123", false],
    ["data:image/png;base64,AAAA", false],
    ["javascript:alert(1)", false],
    ["//host/a.png", false],
    ["", false],
  ])("decides on the image %j: %s", (url, allowed) => {
    expect(isAllowedImageUrl(url)).toBe(allowed);
  });
});
