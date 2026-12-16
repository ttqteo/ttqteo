import { Editor } from "@tiptap/react";
import { parseFragment } from "parse5";
import { afterEach, describe, expect, it } from "vitest";
import { postExtensions } from "@/components/extensions/post-extensions";
import { markdownToPostHtml } from "./markdown-to-post-html";
import { blocksWithoutMarkdown, findUnsafe } from "./stored-html";

const NBSP = String.fromCharCode(0xa0);

let editor: Editor | null = null;

afterEach(() => {
  editor?.destroy();
  editor = null;
});

/** The value of an attribute of the first element that has it. */
function attributeOf(source: string, name: string): string | undefined {
  const stack: unknown[] = [parseFragment(source)];
  while (stack.length > 0) {
    const node = stack.pop() as {
      attrs?: { name: string; value: string }[];
      childNodes?: unknown[];
    };
    const found = node.attrs?.find((attr) => attr.name === name);
    if (found) return found.value;
    stack.push(...[...(node.childNodes ?? [])].reverse());
  }
  return undefined;
}

/** What the editor writes back after opening `html`. */
function viaEditor(html: string): string {
  editor = new Editor({
    element: document.createElement("div"),
    extensions: postExtensions,
    content: html,
  });
  const out = editor.getHTML();
  editor.destroy();
  editor = null;
  return out;
}

/**
 * The editor opens the result and writes the same string, and writes it again
 * the second time. This is the whole point of the converter: a post made here
 * opens in /admin and saves without a change.
 */
function convert(markdown: string) {
  const result = markdownToPostHtml(markdown);
  const once = viaEditor(result.html);
  expect(once).toBe(result.html);
  expect(viaEditor(once)).toBe(result.html);
  return result;
}

const html = (markdown: string) => convert(markdown).html;

/** Things a browser would run or follow from `html`, found the way a browser reads it. */
function liveProblems(source: string): string[] {
  const problems: string[] = [];
  const stack: unknown[] = [parseFragment(source)];
  while (stack.length > 0) {
    const node = stack.pop() as {
      tagName?: string;
      attrs?: { name: string; value: string }[];
      childNodes?: unknown[];
    };
    if (node.tagName === "script" || node.tagName === "iframe" || node.tagName === "style") {
      problems.push(`<${node.tagName}>`);
    }
    for (const { name, value } of node.attrs ?? []) {
      if (/^on/i.test(name)) problems.push(name);
      const flat = value.replace(/[\x00-\x20]/g, "").toLowerCase();
      if (/^(javascript|data|vbscript):/.test(flat)) problems.push(`${name}=${flat}`);
    }
    stack.push(...(node.childNodes ?? []));
  }
  return problems;
}

describe("text", () => {
  it.each([
    ["a paragraph", "Hello world"],
    ["two paragraphs", "One\n\nTwo"],
    ["Vietnamese", "Tiếng Việt có dấu: Đây là một bài viết về lập trình, được viết cho người mới."],
    ["a soft line break is a space", "one\ntwo\nthree"],
    ["a hard break with two spaces", "one  \ntwo"],
    ["a hard break with a backslash", "one\\\ntwo"],
    ["spaces collapse", "a    b     c"],
    ["a space at the edge of an emphasis", "**bold **text and *it *here"],
    ["less-than, greater-than and ampersand", "a < b && c > d, AT&T"],
    ["a no-break space", `a${NBSP}b`],
    ["a quote and an apostrophe", `He said "hi" and it's fine`],
    ["escaped characters", "\\*not emphasis\\* and \\# not a heading"],
    ["a thematic break", "above\n\n---\n\nbelow"],
  ])("%s", (_name, markdown) => {
    expect(html(markdown)).not.toBe("");
  });

  it("writes a paragraph as <p>", () => {
    expect(html("Hello")).toBe("<p>Hello</p>");
  });

  it("writes a soft line break as a space", () => {
    expect(html("one\ntwo")).toBe("<p>one two</p>");
  });

  it("writes a hard break as <br>", () => {
    expect(html("one  \ntwo")).toBe("<p>one<br>two</p>");
  });

  it("writes an empty text as nothing", () => {
    expect(markdownToPostHtml("").html).toBe("");
    expect(markdownToPostHtml("  \n\n  ").html).toBe("");
  });
});

describe("headings", () => {
  it("keeps headings 1 to 3", () => {
    expect(html("# One\n\n## Two\n\n### Three")).toBe("<h1>One</h1><h2>Two</h2><h3>Three</h3>");
  });

  it("writes a setext heading as a heading", () => {
    expect(html("Title\n=====")).toBe("<h1>Title</h1>");
  });

  it("keeps marks in a heading", () => {
    expect(html("## A **bold** and `code` heading")).toBe(
      "<h2>A <strong>bold</strong> and <code>code</code> heading</h2>",
    );
  });

  it("drops an empty heading", () => {
    expect(html("#\n\ntext")).toBe("<p>text</p>");
  });
});

describe("marks", () => {
  it.each([
    ["bold", "**b**", "<p><strong>b</strong></p>"],
    ["italic with stars", "*i*", "<p><em>i</em></p>"],
    ["italic with underscores", "_i_", "<p><em>i</em></p>"],
    ["strike", "~~s~~", "<p><s>s</s></p>"],
    ["code", "`c`", "<p><code>c</code></p>"],
    ["bold and italic", "***bi***", "<p><strong><em>bi</em></strong></p>"],
    ["italic outside bold gives the editor's order", "*__bi__*", "<p><strong><em>bi</em></strong></p>"],
    ["strike outside bold gives the editor's order", "~~**bs**~~", "<p><strong><s>bs</s></strong></p>"],
    ["bold outside strike", "**~~bs~~**", "<p><strong><s>bs</s></strong></p>"],
    ["all three", "~~*__x__*~~", "<p><strong><em><s>x</s></em></strong></p>"],
  ])("%s", (_name, markdown, expected) => {
    expect(html(markdown)).toBe(expected);
  });

  it("drops bold from the code inside it, as the editor does", () => {
    expect(html("**bold `code` bold**")).toBe(
      "<p><strong>bold </strong><code>code</code><strong> bold</strong></p>",
    );
  });

  it("drops italic and strike from the code inside them", () => {
    expect(html("*a `c` b* and ~~x `d` y~~")).toBe(
      "<p><em>a </em><code>c</code><em> b</em> and <s>x </s><code>d</code><s> y</s></p>",
    );
  });

  it("keeps marks that end and begin next to each other", () => {
    expect(html("**a***b*")).toBe("<p><strong>a</strong><em>b</em></p>");
  });

  it("keeps a mark open across a line break", () => {
    expect(html("**a  \nb**")).toBe("<p><strong>a<br>b</strong></p>");
  });

  it("joins two code spans that touch", () => {
    expect(html("`a``b`")).toBe("<p><code>a``b</code></p>");
    expect(html("`a` `b`")).toBe("<p><code>a</code> <code>b</code></p>");
  });
});

describe("links", () => {
  const A =
    '<a target="_blank" rel="noopener noreferrer" class="underline underline-offset-2 cursor-pointer"';

  it("writes a link the way the editor does", () => {
    expect(html("[site](https://example.com/a?b=1&c=2)")).toBe(
      `<p>${A} href="https://example.com/a?b=1&amp;c=2">site</a></p>`,
    );
  });

  it("keeps marks inside the link and one link around them", () => {
    expect(html("[a **b** c](https://example.com)")).toBe(
      `<p>${A} href="https://example.com">a <strong>b</strong> c</a></p>`,
    );
  });

  it("puts the link outside bold, whichever way it was written", () => {
    expect(html("**[a](https://example.com)**")).toBe(
      `<p>${A} href="https://example.com"><strong>a</strong></a></p>`,
    );
  });

  it("joins two links to the same address", () => {
    expect(html("[a](https://example.com)[b](https://example.com)")).toBe(
      `<p>${A} href="https://example.com">ab</a></p>`,
    );
  });

  it("keeps two links to different addresses apart", () => {
    expect(html("[a](https://one.test) [b](https://two.test)")).toContain("</a> <a ");
  });

  it("writes an autolink and a bare address as links", () => {
    expect(html("<https://example.com> and https://example.org and www.example.net")).toContain(
      `href="http://www.example.net"`,
    );
  });

  it("resolves a reference link and drops its definition", () => {
    expect(html("[text][ref]\n\n[ref]: https://example.com")).toBe(
      `<p>${A} href="https://example.com">text</a></p>`,
    );
  });

  it("keeps a link around code and loses the code style, with a warning", () => {
    const { html: out, warnings } = convert("See [`npm test`](https://example.com/docs) first");
    expect(out).toBe(`<p>See ${A} href="https://example.com/docs">npm test</a> first</p>`);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/^line 1: .*link around code/);
  });

  it("keeps a link around text that has code in the middle", () => {
    const { html: out } = convert("[run `x` now](https://example.com)");
    expect(out).toBe(`<p>${A} href="https://example.com">run x now</a></p>`);
  });

  it.each([
    "https://example.com/x",
    "http://example.com/x",
    "HTTPS://EXAMPLE.COM/x",
    "mailto:me@example.com",
    "tel:+84123456789",
    "/blog/post",
    "../sibling",
    "page.html",
    "#section",
    "?q=1",
  ])("keeps the link %s", (url) => {
    const { html: out, warnings } = convert(`[x](<${url}>)`);
    expect(out).toContain(`href="${url.replace(/&/g, "&amp;")}"`);
    expect(warnings).toEqual([]);
  });

  it.each([
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html;base64,PHNjcmlwdD4=",
    "vbscript:msgbox(1)",
    "ftp://example.com/file",
    "file:///etc/passwd",
    "sms:+84123",
    "//evil.example/x",
    "",
  ])("leaves only the text for the link %j", (url) => {
    const { html: out, warnings } = convert(`[the text](<${url}>)`);
    expect(out).toBe("<p>the text</p>");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/link/);
  });

  it("warns with the place of a removed link", () => {
    const { warnings } = convert("fine\n\nnot [fine](javascript:x)");
    expect(warnings[0]).toMatch(/^line 3: /);
  });
});

describe("images", () => {
  const IMG = '<img class="rounded-lg border my-4"';

  it("writes an image as a block", () => {
    expect(html("![A cat](https://example.com/cat.png)")).toBe(
      `${IMG} src="https://example.com/cat.png" alt="A cat">`,
    );
  });

  it("keeps a title", () => {
    expect(html('![a](/x.png "The title")')).toBe(`${IMG} src="/x.png" alt="a" title="The title">`);
  });

  it("writes an image with no alt text", () => {
    expect(html("![](/x.png)")).toBe(`${IMG} src="/x.png" alt="">`);
  });

  it("takes an image out of a paragraph", () => {
    expect(html("before ![a](/x.png) after")).toBe(
      `<p>before</p>${IMG} src="/x.png" alt="a"><p>after</p>`,
    );
  });

  it("takes two images out of one line", () => {
    expect(html("![a](/a.png) ![b](/b.png)")).toBe(
      `${IMG} src="/a.png" alt="a">${IMG} src="/b.png" alt="b">`,
    );
  });

  it("takes an image out of a heading and keeps the heading text on both sides", () => {
    expect(html("## Before ![a](/x.png) after")).toBe(
      `<h2>Before</h2>${IMG} src="/x.png" alt="a"><h2>after</h2>`,
    );
  });

  it("takes an image out of a link and warns that the link is gone from it", () => {
    const { html: out, warnings } = convert("[![badge](/b.png)](https://example.com)");
    expect(out).toBe(`${IMG} src="/b.png" alt="badge">`);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/image inside a link/);
  });

  it("keeps the link on the text around an image in it", () => {
    const { html: out } = convert("[go ![a](/x.png) now](https://example.com)");
    expect(out).toMatch(/^<p><a [^>]*>go<\/a><\/p><img [^>]*><p><a [^>]*>now<\/a><\/p>$/);
  });

  it("keeps an image in a list item and in a table cell", () => {
    expect(html("- text ![a](/x.png)")).toBe(`<ul><li><p>text</p>${IMG} src="/x.png" alt="a"></li></ul>`);
    expect(html("| a |\n|---|\n| ![i](/x.png) |")).toContain(`<td colspan="1" rowspan="1">${IMG} src="/x.png" alt="i"></td>`);
  });

  it("starts a list item with an empty paragraph when it starts with an image", () => {
    expect(html("- ![a](/x.png)")).toBe(`<ul><li><p></p>${IMG} src="/x.png" alt="a"></li></ul>`);
  });

  it("resolves a reference image", () => {
    expect(html("![a][i]\n\n[i]: https://example.com/i.png")).toBe(
      `${IMG} src="https://example.com/i.png" alt="a">`,
    );
  });

  it.each(["/img/a.png", "./a.png", "a.png", "http://example.com/a.png"])("keeps the image %s", (src) => {
    expect(html(`![a](${src})`)).toContain(`src="${src}"`);
  });

  it.each([
    "data:image/svg+xml;base64,PHN2Zz4=",
    "javascript:alert(1)",
    "ftp://example.com/a.png",
    "mailto:a@example.com",
    "//evil.example/a.png",
  ])("leaves the alt text and warns for the image %s", (src) => {
    const { html: out, warnings } = convert(`![the alt](<${src}>)`);
    expect(out).toBe("<p>the alt</p>");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/image/);
  });

  it("leaves nothing but a warning for a removed image with no alt text", () => {
    // Not through `convert`: the editor writes an empty paragraph for no content.
    const { html: out, warnings } = markdownToPostHtml("![](data:image/png;base64,AAAA)");
    expect(out).toBe("");
    expect(warnings).toHaveLength(1);
  });

  it("escapes a quote and angle brackets in alt text", () => {
    const { html: out } = markdownToPostHtml('![say "hi" <b> & more](/x.png)');
    // Written as a current browser writes it. happy-dom leaves `<` as it is in
    // an attribute, so the string is not compared with the editor's here.
    expect(out).toContain('alt="say &quot;hi&quot; &lt;b&gt; &amp; more"');
    expect(attributeOf(viaEditor(out), "alt")).toBe('say "hi" <b> & more');
  });
});

describe("lists", () => {
  it.each([
    ["bullets", "- a\n- b\n- c"],
    ["numbers", "1. a\n2. b\n3. c"],
    ["numbers that start at 3", "3. a\n4. b"],
    ["numbers that start at 0", "0. a\n1. b"],
    ["a list in a list", "- a\n  - b\n    - c\n  - d\n- e"],
    ["bullets in numbers", "1. a\n   - b\n   - c\n2. d"],
    ["numbers in bullets", "- a\n  1. b\n  2. c"],
    ["a loose list", "- a\n\n- b\n\n- c"],
    ["two paragraphs in an item", "- a\n\n  more of a\n- b"],
    ["a list that starts with a list", "- - a\n  - b"],
    ["an item that starts with code", "1. ```js\n   x()\n   ```\n2. y"],
    ["an empty item", "-\n- b"],
    ["a quote in an item", "- a\n  > quoted"],
    ["two lists one after another", "- a\n\n<!-- split -->\n\n1. b"],
    ["marks and links in an item", "- **a** and [b](https://example.com) and `c`"],
  ])("%s", (_name, markdown) => {
    expect(html(markdown)).toMatch(/^<[uo]l/);
  });

  it("writes an item as a paragraph in <li>", () => {
    expect(html("- a\n- b")).toBe("<ul><li><p>a</p></li><li><p>b</p></li></ul>");
  });

  it("writes the start of a numbered list only when it is not 1", () => {
    expect(html("1. a")).toBe("<ol><li><p>a</p></li></ol>");
    expect(html("5. a")).toBe('<ol start="5"><li><p>a</p></li></ol>');
    expect(html("0. a")).toBe('<ol start="0"><li><p>a</p></li></ol>');
  });

  it("nests a list inside the item that holds it", () => {
    expect(html("- a\n  - b")).toBe("<ul><li><p>a</p><ul><li><p>b</p></li></ul></li></ul>");
  });

  it("keeps a task item's box as text and warns once for the list", () => {
    const { html: out, warnings } = convert("- [ ] todo\n- [x] done\n- plain");
    expect(out).toBe(
      "<ul><li><p>[ ] todo</p></li><li><p>[x] done</p></li><li><p>plain</p></li></ul>",
    );
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/^line 1: .*task/);
  });

  it("puts a task box in its own paragraph when the item does not start with one", () => {
    const { html: out } = convert("- [x]\n  ```\n  code\n  ```");
    expect(out).toContain("<li><p>[x]</p><pre>");
  });
});

describe("quotes and callouts", () => {
  it("writes a quote", () => {
    expect(html("> one\n>\n> two")).toBe("<blockquote><p>one</p><p>two</p></blockquote>");
  });

  it("writes a quote in a quote", () => {
    expect(html("> a\n>\n> > b")).toBe("<blockquote><p>a</p><blockquote><p>b</p></blockquote></blockquote>");
  });

  it("writes a list in a quote and a quote in a list", () => {
    expect(html("> - a\n> - b")).toBe("<blockquote><ul><li><p>a</p></li><li><p>b</p></li></ul></blockquote>");
  });

  it("writes an empty quote with a paragraph in it", () => {
    expect(html(">")).toBe("<blockquote><p></p></blockquote>");
  });

  it.each([
    ["NOTE", "note"],
    ["TIP", "tip"],
    ["IMPORTANT", "note"],
    ["WARNING", "warning"],
    ["CAUTION", "danger"],
  ])("writes the alert %s as the %s callout", (type, variant) => {
    expect(html(`> [!${type}]\n> Be careful here`)).toBe(
      `<div class="callout callout-${variant}" data-callout="${variant}"><p>Be careful here</p></div>`,
    );
  });

  it("reads the alert type in any case", () => {
    expect(html("> [!tip]\n> x")).toContain('data-callout="tip"');
  });

  it("keeps several blocks in an alert", () => {
    expect(html("> [!WARNING]\n> first\n>\n> - a\n> - b\n>\n> ```js\n> x()\n> ```")).toBe(
      '<div class="callout callout-warning" data-callout="warning"><p>first</p>' +
        "<ul><li><p>a</p></li><li><p>b</p></li></ul>" +
        '<pre><code class="language-js">x()</code></pre></div>',
    );
  });

  it("starts an alert after a hard break at the marker", () => {
    expect(html("> [!NOTE]  \n> text")).toBe(
      '<div class="callout callout-note" data-callout="note"><p>text</p></div>',
    );
  });

  it("writes an alert with nothing in it as a callout with a paragraph", () => {
    expect(html("> [!NOTE]")).toBe(
      '<div class="callout callout-note" data-callout="note"><p></p></div>',
    );
  });

  it("keeps marks and links in an alert", () => {
    expect(html("> [!TIP]\n> use **bold** and [a](https://example.com)")).toContain(
      "<strong>bold</strong>",
    );
  });

  it("leaves a marker with text after it on the same line as a plain quote", () => {
    expect(html("> [!NOTE] text on the same line")).toBe(
      "<blockquote><p>[!NOTE] text on the same line</p></blockquote>",
    );
  });

  it("leaves an unknown alert type as a plain quote", () => {
    expect(html("> [!DANGER]\n> x")).toBe("<blockquote><p>[!DANGER] x</p></blockquote>");
  });

  it("gives a callout in a list item", () => {
    expect(html("- a\n  > [!NOTE]\n  > x")).toContain('<div class="callout callout-note"');
  });
});

describe("code", () => {
  it("writes a code block with its language", () => {
    expect(html("```ts\nconst a = 1;\n```")).toBe(
      '<pre><code class="language-ts">const a = 1;</code></pre>',
    );
  });

  it("writes a code block with no language", () => {
    expect(html("```\nplain\n```")).toBe("<pre><code>plain</code></pre>");
  });

  it("escapes < and & in a code block", () => {
    expect(html("```html\n<div class=\"a\">&amp; Array<string></div>\n```")).toBe(
      '<pre><code class="language-html">&lt;div class="a"&gt;&amp;amp; Array&lt;string&gt;&lt;/div&gt;</code></pre>',
    );
  });

  it("writes a mermaid block", () => {
    expect(html("```mermaid\ngraph TD\n  A --> B\n```")).toBe(
      '<pre><code class="language-mermaid">graph TD\n  A --&gt; B</code></pre>',
    );
  });

  it("keeps lines, blank lines and indentation in code", () => {
    expect(html("```py\ndef f():\n\n    return 1\n```")).toBe(
      '<pre><code class="language-py">def f():\n\n    return 1</code></pre>',
    );
  });

  it("writes an indented code block", () => {
    expect(html("    indented\n    code")).toBe("<pre><code>indented\ncode</code></pre>");
  });

  it("writes an empty code block", () => {
    expect(html("```\n```")).toBe("<pre><code></code></pre>");
  });

  it("keeps a code block with a leading blank line", () => {
    expect(html("```\n\nfoo\n```")).toBe("<pre><code>\nfoo</code></pre>");
  });

  it("writes the language in lower case", () => {
    expect(html("```JavaScript\nx\n```")).toContain('class="language-javascript"');
  });

  it("ignores a language that is not a name, with a warning", () => {
    const { html: out, warnings } = convert('```{"a":"<b>"}\nx\n```');
    expect(out).toBe("<pre><code>x</code></pre>");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/^line 1: .*language/);
  });

  it("keeps the first word of the info string as the language", () => {
    expect(html("```js {1,3} title=x\nx\n```")).toContain('class="language-js"');
  });

  it("writes code spans with &, < and >", () => {
    expect(html("`a<b && c>d`")).toBe("<p><code>a&lt;b &amp;&amp; c&gt;d</code></p>");
  });
});

describe("tables", () => {
  it("writes a table the way the editor does", () => {
    expect(html("| A | B |\n|---|---|\n| 1 | 2 |")).toBe(
      '<div class="tableWrapper"><table style="min-width: 50px;"><colgroup>' +
        '<col style="min-width: 25px;"><col style="min-width: 25px;"></colgroup><tbody>' +
        '<tr><th colspan="1" rowspan="1"><p>A</p></th><th colspan="1" rowspan="1"><p>B</p></th></tr>' +
        '<tr><td colspan="1" rowspan="1"><p>1</p></td><td colspan="1" rowspan="1"><p>2</p></td></tr>' +
        "</tbody></table></div>",
    );
  });

  it("keeps marks, links and code in cells", () => {
    const out = html(
      "| Name | Use |\n|:--|--:|\n| **bold** | [link](https://example.com) and `code` |\n| *it* | ~~gone~~ |",
    );
    expect(out).toContain("<p><strong>bold</strong></p>");
    expect(out).toContain("<code>code</code>");
    expect(out).toContain("<s>gone</s>");
  });

  it("writes an empty cell as an empty paragraph", () => {
    expect(html("| A | B |\n|---|---|\n|   | 2 |")).toContain(
      '<td colspan="1" rowspan="1"><p></p></td>',
    );
  });

  it("pads a short row and cuts a long one", () => {
    const out = html("| A | B |\n|---|---|\n| 1 |\n| 1 | 2 | 3 |");
    expect(out.match(/<td /g)).toHaveLength(4);
    expect(out.match(/<th /g)).toHaveLength(2);
  });

  it("writes <br> in a cell as a line break", () => {
    expect(html("| A |\n|---|\n| one<br>two |")).toContain("<p>one<br>two</p>");
    expect(html("| A |\n|---|\n| one<br/>two<BR />three |")).toContain("<p>one<br>two<br>three</p>");
  });

  it("keeps a pipe that was escaped", () => {
    expect(html("| A |\n|---|\n| a \\| b |")).toContain("<p>a | b</p>");
  });

  it("writes a table that has only a header", () => {
    expect(html("| A | B |\n|---|---|")).toContain("<th ");
  });

  it("writes a table next to other blocks", () => {
    expect(html("before\n\n| A |\n|---|\n| 1 |\n\nafter")).toMatch(/^<p>before<\/p><div class="tableWrapper">.*<\/div><p>after<\/p>$/);
  });

  it("writes a table in a list item", () => {
    expect(html("- item\n\n  | A |\n  |---|\n  | 1 |")).toContain("<li><p>item</p><div class=\"tableWrapper\">");
  });
});

describe("raw HTML", () => {
  it("writes <br> as a line break", () => {
    expect(html("one<br>two<br/>three<BR>four")).toBe("<p>one<br>two<br>three<br>four</p>");
  });

  it("leaves nothing behind for a comment", () => {
    expect(html("a <!-- hidden --> b")).toBe("<p>a b</p>");
    expect(markdownToPostHtml("<!-- only a comment -->").html).toBe("");
    expect(html("<!--\nmulti\nline\n-->\n\ntext")).toBe("<p>text</p>");
    // Inside a line it is not a comment until it is closed, so it is only text.
    expect(html("a <!-- never closed")).toBe("<p>a &lt;!-- never closed</p>");
    // At the start of a line it runs to the end, as in a browser.
    expect(html("text\n\n<!-- never closed\nstill hidden")).toBe("<p>text</p>");
    expect(markdownToPostHtml("a <!-- hidden --> b").warnings).toEqual([]);
  });

  it("shows Array<string> as that text, with one warning", () => {
    const { html: out, warnings } = convert("Use Array<string> for the list");
    expect(out).toBe("<p>Use Array&lt;string&gt; for the list</p>");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/^line 1: .*<string>/);
  });

  it("shows any other tag as text, with a warning that names its place", () => {
    const { html: out, warnings } = convert("one\n\ntwo <span class=\"x\">three</span> four");
    expect(out).toBe('<p>one</p><p>two &lt;span class="x"&gt;three&lt;/span&gt; four</p>');
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toMatch(/^line 3: .*<span class="x">/);
  });

  it("shows a block of HTML as text", () => {
    const { html: out, warnings } = convert('<div align="center">\n  <b>hi</b>\n</div>');
    expect(out).toBe('<p>&lt;div align="center"&gt; &lt;b&gt;hi&lt;/b&gt; &lt;/div&gt;</p>');
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings[0]).toMatch(/^line 1: /);
  });

  it("names the line of a tag inside a block of HTML", () => {
    const { warnings } = convert("<div>\ntext\n<b>x</b>\n</div>");
    expect(warnings.some((w) => w.startsWith("line 3: ") && w.includes("<b>"))).toBe(true);
  });

  it("writes <br> in a block of HTML as a line break", () => {
    expect(html("<div>\none<br>\ntwo\n</div>")).toContain("one<br>two");
  });

  it("keeps the marks around a tag that is shown as text", () => {
    expect(html("**Array<string>**")).toBe("<p><strong>Array&lt;string&gt;</strong></p>");
  });

  it("does not take a plain comparison for a tag", () => {
    const { html: out, warnings } = convert("1 < 2 and 3 > 2, a<b, <3");
    expect(out).toBe("<p>1 &lt; 2 and 3 &gt; 2, a&lt;b, &lt;3</p>");
    expect(warnings).toEqual([]);
  });

  it("drops a block that is only line breaks", () => {
    expect(html("<br>\n\ntext")).toBe("<p>text</p>");
  });
});

describe("footnotes", () => {
  it("makes a footnote plain text and warns once for it", () => {
    const { html: out, warnings } = convert("A claim[^1] here.\n\n[^1]: The source.");
    expect(out).toBe("<p>A claim[^1] here.</p><p>[^1]: The source.</p>");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/^line 1: .*\[\^1\].*line 1.*line 3/);
  });

  it("warns once for a footnote used twice", () => {
    const { warnings } = convert("a[^n] b[^n]\n\n[^n]: note");
    expect(warnings).toHaveLength(1);
  });

  it("warns once for each footnote", () => {
    const { warnings } = convert("a[^1] b[^2]\n\n[^1]: one\n[^2]: two");
    expect(warnings).toHaveLength(2);
  });
});

describe("warnings", () => {
  it("gives none for clean Markdown", () => {
    const { warnings } = convert(
      [
        "# Title",
        "",
        "Text with **bold**, *italic*, ~~strike~~, `code` and [a link](https://example.com).",
        "",
        "- a",
        "- b",
        "",
        "1. one",
        "2. two",
        "",
        "> quote",
        "",
        "> [!NOTE]",
        "> note",
        "",
        "```ts",
        "const a = 1;",
        "```",
        "",
        "| A | B |",
        "|---|---|",
        "| 1 | 2 |",
        "",
        "![img](https://example.com/a.png)",
        "",
        "---",
      ].join("\n"),
    );
    expect(warnings).toEqual([]);
  });

  it("turns headings 4 to 6 into heading 3, each with a warning that names its line", () => {
    const { html: out, warnings } = convert("# T\n\n#### Four\n\ntext\n\n###### Six");
    expect(out).toBe("<h1>T</h1><h3>Four</h3><p>text</p><h3>Six</h3>");
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toMatch(/^line 3: heading 4/);
    expect(warnings[1]).toMatch(/^line 7: heading 6/);
  });

  it("lists warnings in the order of the text", () => {
    const { warnings } = convert("a[^1]\n\n#### h\n\n- [ ] t\n\n[^1]: f");
    const lines = warnings.map((w) => Number(/^line (\d+)/.exec(w)?.[1]));
    expect(lines).toEqual([...lines].sort((a, b) => a - b));
    expect(warnings).toHaveLength(3);
  });
});

describe("one long post", () => {
  const post = [
    "# Viết một trình biên dịch nhỏ",
    "",
    "Bài này đi qua **ba bước**: *lexer*, parser và sinh mã. Mã nguồn ở [GitHub](https://github.com/example/mini) và có `Array<string>` trong ví dụ.",
    "",
    "> [!TIP]",
    "> Đọc từ trên xuống. Có **một** bảng tóm tắt ở cuối.",
    "",
    "## 1. Lexer",
    "",
    "Lexer cắt chuỗi thành token:",
    "",
    "1. đọc ký tự",
    "2. gom thành từ",
    "   - từ khóa: `let`, `fn`",
    "   - định danh",
    "     1. chữ cái",
    "     2. chữ số",
    "3. trả về token",
    "",
    "```ts",
    "type Token = { kind: string; text: string };",
    "const tokens: Array<Token> = [];",
    "if (a < b && c > d) tokens.push({ kind: \"x\", text: \"&\" });",
    "```",
    "",
    "> Một câu trích dẫn.",
    ">",
    "> - có danh sách",
    "> - trong trích dẫn",
    "",
    "## 2. Parser",
    "",
    "```mermaid",
    "graph TD",
    "  A[Token] --> B[AST]",
    "```",
    "",
    "| Bước | Vào | Ra |",
    "|:--|:-:|--:|",
    "| lexer | **chuỗi** | token |",
    "| parser | token | `AST` |",
    "| sinh mã |  | [bytecode](https://example.com/bytecode) |",
    "",
    "![Sơ đồ tổng quan](https://example.com/overview.png)",
    "",
    "Dòng một  ",
    "dòng hai trong cùng đoạn.",
    "",
    "> [!WARNING]",
    "> Đừng chạy mã lạ.",
    "",
    "- [ ] viết test",
    "- [x] viết bài",
    "",
    "#### Ghi chú nhỏ",
    "",
    "Xem thêm[^1].",
    "",
    "---",
    "",
    "[^1]: Một chú thích.",
  ].join("\n");

  it("opens in the editor and comes back as the same string, twice", () => {
    const { html: out, warnings } = convert(post);
    expect(out.length).toBeGreaterThan(1000);
    // heading 4, the task list and the footnote
    expect(warnings).toHaveLength(3);
  });

  it("comes through the safety check", () => {
    expect(findUnsafe(markdownToPostHtml(post).html)).toEqual([]);
  });

  it("holds no link card and no private note, so a Markdown rewrite loses nothing", () => {
    expect(blocksWithoutMarkdown(markdownToPostHtml(post).html)).toEqual([]);
  });
});

describe("what the safety check must keep out", () => {
  const SOURCES = [
    "<script>alert(1)</script>",
    "<script src=https://evil.test/x.js></script>",
    "<img src=x onerror=alert(1)>",
    '<a href="javascript:alert(1)" onclick="alert(2)">x</a>',
    "text <svg onload=alert(1)> text",
    '<iframe src="https://evil.test"></iframe>',
    "<style>body{display:none}</style>",
    "[x](javascript:alert(1))",
    "[x](JaVaScRiPt:alert(1))",
    "[x](&#106;avascript:alert(1))",
    "[x](&#x6A;&#x61;vascript&colon;alert(1))",
    "[x](java&#x09;script:alert(1))",
    "[x](java&#10;script:alert(1))",
    "[x](<java\tscript:alert(1)>)",
    "[x](<javascript:alert(1)>)",
    "[x](<data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==>)",
    "[x](vbscript:msgbox(1))",
    "![x](javascript:alert(1))",
    "![x](data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+)",
    "[x][r]\n\n[r]: javascript:alert(1)",
    "<javascript:alert(1)>",
    "| a |\n|---|\n| [x](javascript:alert(1)) <img src=x onerror=alert(1)> |",
    "- [x](javascript:alert(1))\n- <script>alert(1)</script>",
    "> [!NOTE]\n> [x](javascript:alert(1)) <img src=x onerror=alert(1)>",
    '![x" onerror="alert(1)](/a.png)',
    '[x](/a.png "t\\" onmouseover=\\"alert(1)")',
    '```html\n<script>alert(1)</script>\n```',
  ];

  it.each(SOURCES)("%j", (source) => {
    const { html: out } = convert(source);
    expect(liveProblems(out)).toEqual([]);
    expect(findUnsafe(out)).toEqual([]);
  });

  it("keeps the text of a link it removes", () => {
    expect(html("[click me](javascript:alert(1))")).toBe("<p>click me</p>");
  });

  it("shows a tag as text and does not run it", () => {
    expect(html("<script>alert(1)</script>")).toBe("<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>");
  });

  it("cannot put <aside into an attribute", () => {
    // Not through `convert`: it writes `<` as `&lt;` in an attribute, as a
    // current browser does, and happy-dom does not.
    const { html: out } = markdownToPostHtml('![<aside data-private-note></aside>](/a.png "</aside><aside>")');
    expect(out).not.toMatch(/<\/?aside/i);
    expect(findUnsafe(out)).toEqual([]);
    expect(blocksWithoutMarkdown(out)).toEqual([]);
  });

  it("still writes alt text that talks about an aside", () => {
    const { html: out, warnings } = markdownToPostHtml("![the <aside> element](/a.png)");
    expect(out).toContain('alt="the &lt;aside&gt; element"');
    expect(warnings).toEqual([]);
  });
});

describe("the editor's own output", () => {
  function written(json: unknown): string {
    editor = new Editor({
      element: document.createElement("div"),
      extensions: postExtensions,
      content: json as never,
    });
    const out = editor.getHTML();
    editor.destroy();
    editor = null;
    return out;
  }

  const card = (attrs: Record<string, unknown>) => ({ type: "linkCard", attrs });

  const post = written({
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Title" }] },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "all marks", marks: [{ type: "bold" }, { type: "italic" }, { type: "strike" }, { type: "underline" }, { type: "link", attrs: { href: "https://example.com" } }] },
          { type: "hardBreak" },
          { type: "text", text: "code", marks: [{ type: "code" }] },
        ],
      },
      { type: "image", attrs: { src: "https://example.com/a.png", alt: "a", title: "t" } },
      {
        type: "bulletList",
        content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }] }],
      },
      {
        type: "orderedList",
        attrs: { start: 3 },
        content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "y" }] }] }],
      },
      { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "q" }] }] },
      { type: "codeBlock", attrs: { language: "ts" }, content: [{ type: "text", text: "a < b" }] },
      { type: "horizontalRule" },
      { type: "callout", attrs: { variant: "danger" }, content: [{ type: "paragraph", content: [{ type: "text", text: "c" }] }] },
      { type: "privateNote", content: [{ type: "paragraph", content: [{ type: "text", text: "secret" }] }] },
      card({
        url: "https://example.com/post",
        mode: "bookmark",
        title: "A <title> & more",
        description: "d",
        image: "https://example.com/i.png",
        favicon: "https://example.com/f.ico",
      }),
      card({ url: "https://example.com/bare", mode: "bookmark" }),
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [{ type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "h" }] }] }],
          },
          {
            type: "tableRow",
            content: [{ type: "tableCell", content: [{ type: "paragraph" }] }],
          },
        ],
      },
    ],
  });

  // Kept apart from `post`: happy-dom loads the page of an iframe it parses,
  // so the editor is never asked to open this one. Writing it is enough here.
  const embed = written({
    type: "doc",
    content: [
      card({
        url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30",
        mode: "embed",
        title: "Video",
        embedSrc: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=30",
      }),
    ],
  });

  it("is accepted by the safety check, whatever the editor writes", () => {
    expect(post).toContain("data-link-card");
    expect(post).toContain("data-private-note");
    expect(embed).toContain("<iframe");
    expect(findUnsafe(post)).toEqual([]);
    expect(findUnsafe(embed)).toEqual([]);
  });

  it("is found by blocksWithoutMarkdown", () => {
    expect(blocksWithoutMarkdown(post)).toEqual(["private note", "link card", "link card"]);
    expect(blocksWithoutMarkdown(embed)).toEqual(["link card"]);
  });

  it("is written back unchanged by the editor", () => {
    expect(viaEditor(post)).toBe(post);
  });

  it("accepts the first form of an embed card", () => {
    const legacy =
      '<div data-youtube-id="dQw4w9WgXcQ" data-start="30"><iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=30"></iframe></div>';
    expect(findUnsafe(legacy)).toEqual([]);
    expect(blocksWithoutMarkdown(legacy)).toEqual(["link card"]);
  });
});
