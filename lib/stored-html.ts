import {
  defaultTreeAdapter,
  html as parse5Html,
  parseFragment,
  serialize,
  type DefaultTreeAdapterMap,
} from "parse5";

/**
 * Rules for the HTML stored in a post, for code that edits it without an
 * editor. This runs in a Node route, so there is no DOM here and no tiptap: the
 * editor's extensions carry React views. parse5 reads the HTML the way a
 * browser does, and the lists below are a copy of what those extensions write.
 * The copy is kept true by a test in `markdown-to-post-html.test.ts`: it has
 * the real editor write every kind of block and runs this check on the result.
 *
 * Post HTML is shown to readers through `dangerouslySetInnerHTML`, and
 * `stripPrivateNotes` finds private notes by scanning the raw string for
 * `<aside`. So what an edit may add is limited to what the editor itself
 * writes, and one rule is only about that scanner: the text `<aside` must not
 * sit inside an attribute value, where `</aside>` would end a note early and
 * show the rest.
 */

type Node = DefaultTreeAdapterMap["node"];
type Element = DefaultTreeAdapterMap["element"];

// ---------------------------------------------------------------------------
// What the editor writes
// ---------------------------------------------------------------------------

const ALLOWED_TAGS = new Set([
  "p",
  "h1",
  "h2",
  "h3",
  "strong",
  "em",
  "s",
  "u",
  "code",
  "a",
  "br",
  "hr",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "img",
  "table",
  "colgroup",
  "col",
  "tbody",
  "tr",
  "th",
  "td",
  "div",
  "aside",
  "span",
  "iframe",
]);

/** The `data-*` values of a link card. The editor reads them back into a `href` or `src`. */
const CARD_DATA = [
  "data-link-card",
  "data-url",
  "data-title",
  "data-description",
  "data-image",
  "data-favicon",
  "data-embed-src",
];

const ALLOWED_ATTRIBUTES: Record<string, ReadonlySet<string>> = {
  a: new Set(["href", "target", "rel", "class", ...CARD_DATA]),
  img: new Set(["src", "alt", "title", "class", "width", "height", "loading"]),
  code: new Set(["class"]),
  ol: new Set(["start", "type"]),
  span: new Set(["class"]),
  aside: new Set(["class", "data-private-note"]),
  // `data-youtube-id` and `data-start` are the first form of the embed card.
  div: new Set(["class", "data-callout", ...CARD_DATA, "data-youtube-id", "data-start"]),
  iframe: new Set([
    "src",
    "title",
    "loading",
    "frameborder",
    "referrerpolicy",
    "allow",
    "allowfullscreen",
  ]),
  table: new Set(["style"]),
  col: new Set(["style"]),
  th: new Set(["colspan", "rowspan", "colwidth", "data-colwidth"]),
  td: new Set(["colspan", "rowspan", "colwidth", "data-colwidth"]),
};

/** What the table extension writes into `style`: a width in pixels and nothing else. */
const TABLE_STYLE = /^(?:\s*(?:min-)?width:\s*\d+(?:\.\d+)?px\s*;?)+\s*$/i;

/** Attributes that hold a URL, besides `href` on `a` and `src` on `img` and `iframe`. */
const URL_DATA_ATTRIBUTES = new Set(["data-url", "data-image", "data-favicon", "data-embed-src"]);

/** The embed `lib/youtube.ts` writes: the no-cookie host, an 11 character id, maybe a start time. */
const YOUTUBE_EMBED = /^https:\/\/www\.youtube-nocookie\.com\/embed\/[A-Za-z0-9_-]{11}(?:\?start=\d+)?$/;

// ---------------------------------------------------------------------------
// Links
// ---------------------------------------------------------------------------

/**
 * Characters that are removed before a URL is read: controls, spaces and the
 * invisible ones. Built from code points, not written as a literal, so that no
 * line separator ends up inside a regex literal.
 */
const INVISIBLE = new RegExp(
  "[\\x00-\\x20\\xa0" +
    String.fromCharCode(0x1680, 0x180e) +
    `${String.fromCharCode(0x2000)}-${String.fromCharCode(0x2029)}` +
    String.fromCharCode(0x205f, 0x3000, 0xfeff) +
    "]",
  "g",
);

/**
 * The scheme a browser would give a URL, or null when it has none (a path, an
 * anchor, a query). Tabs and newlines are removed from a URL anywhere by the
 * browser, and the rest of the invisible characters are removed here as well,
 * so a tab inside `javascript:` and an entity such as `&#x6A;` (parse5 has
 * already decoded it by the time this is called) both still read as
 * `javascript`.
 */
export function urlScheme(url: string): string | null {
  const match = /^([a-z][a-z0-9+.-]*):/i.exec(cleanUrl(url));
  return match ? match[1].toLowerCase() : null;
}

function cleanUrl(url: string): string {
  return url.replace(INVISIBLE, "");
}

/** `//host/x` and `/\host/x` go to another site, so they are not "a path". */
function leavesTheSite(cleaned: string): boolean {
  return /^[/\\]{2}/.test(cleaned);
}

const LINK_SCHEMES = new Set(["http", "https", "mailto", "tel"]);
const IMAGE_SCHEMES = new Set(["http", "https"]);

/** A link the converter keeps: `http`, `https`, `mailto`, `tel`, a path or an anchor. */
export function isAllowedLinkUrl(url: string): boolean {
  const cleaned = cleanUrl(url);
  if (!cleaned) return false;
  const scheme = urlScheme(url);
  if (scheme) return LINK_SCHEMES.has(scheme);
  return !leavesTheSite(cleaned);
}

/** An image the converter keeps: `http`, `https` or a path. */
export function isAllowedImageUrl(url: string): boolean {
  const cleaned = cleanUrl(url);
  if (!cleaned) return false;
  const scheme = urlScheme(url);
  if (scheme) return IMAGE_SCHEMES.has(scheme);
  return !leavesTheSite(cleaned);
}

// ---------------------------------------------------------------------------
// Reading a tree
// ---------------------------------------------------------------------------

/** The root of a fragment, parsed the way a browser parses `innerHTML` on a `<body>`. */
function parse(html: string) {
  const context = defaultTreeAdapter.createElement("body", parse5Html.NS.HTML, []);
  return parseFragment(context, html, {});
}

function isElement(node: Node): node is Element {
  return "tagName" in node;
}

function childrenOf(node: Node): Node[] {
  const children: Node[] = "childNodes" in node ? [...node.childNodes] : [];
  // A template keeps its content apart from its children.
  if (isElement(node) && node.tagName === "template") {
    const content = (node as unknown as { content?: Node }).content;
    if (content) children.push(content);
  }
  return children;
}

/**
 * Every node in document order. A loop and not recursion, so that a post made
 * of ten thousand nested tags is read and not a stack overflow.
 */
function* nodesOf(root: Node): Generator<Node> {
  const stack: Node[] = [root];
  while (stack.length > 0) {
    const node = stack.pop() as Node;
    yield node;
    const children = childrenOf(node);
    for (let i = children.length - 1; i >= 0; i -= 1) stack.push(children[i]);
  }
}

function attributeOf(element: Element, name: string): string | undefined {
  return element.attrs.find((attr) => attr.name === name)?.value;
}

// ---------------------------------------------------------------------------
// The safety check
// ---------------------------------------------------------------------------

type Tally = Map<string, { label: string; count: number }>;

function shorten(value: string): string {
  const flat = value.replace(/\s+/g, " ").trim();
  return flat.length > 60 ? `${flat.slice(0, 57)}...` : flat;
}

/**
 * Everything in `html` that the editor never writes, counted by kind. A kind
 * is a tag, an attribute on a tag, a link scheme and so on, and `label` is how
 * the refusal names it.
 */
function tally(html: string): Tally {
  const found: Tally = new Map();
  const add = (key: string, label: string) => {
    const entry = found.get(key);
    if (entry) entry.count += 1;
    else found.set(key, { label, count: 1 });
  };

  let asides = 0;
  for (const node of nodesOf(parse(html))) {
    if (node.nodeName === "#comment") {
      add("comment", "an HTML comment");
      continue;
    }
    if (!isElement(node)) continue;
    const tag = node.tagName;

    if (!ALLOWED_TAGS.has(tag)) add(`tag:${tag}`, `a <${tag}> tag`);

    if (tag === "aside") {
      asides += 1;
      if (attributeOf(node, "data-private-note") === undefined) {
        add("aside", "an <aside> that is not a private note");
      }
    }

    if (tag === "iframe") {
      const src = attributeOf(node, "src") ?? "";
      if (!YOUTUBE_EMBED.test(src)) {
        add(`iframe:${src}`, `an iframe from ${shorten(src) || "nowhere"}`);
      }
      if (node.childNodes.length > 0) add("iframe-content", "content inside an iframe");
    }

    for (const { name, value } of node.attrs) {
      if (name.startsWith("on")) {
        add(`handler:${name}`, `the ${name} event handler`);
      } else if (!ALLOWED_ATTRIBUTES[tag]?.has(name)) {
        add(`attribute:${tag}:${name}`, `a ${shorten(name)} attribute on <${tag}>`);
      } else if (name === "style" && !TABLE_STYLE.test(value)) {
        add(`attribute:${tag}:style`, `a style attribute on <${tag}> that is more than a width`);
      }

      const isUrl =
        URL_DATA_ATTRIBUTES.has(name) ||
        (name === "href" && tag === "a") ||
        (name === "src" && (tag === "img" || tag === "iframe"));
      if (isUrl) {
        const scheme = urlScheme(value);
        if (scheme && !LINK_SCHEMES.has(scheme)) {
          add(`scheme:${scheme}`, `a ${shorten(scheme)}: link`);
        }
      }
    }
  }

  // The scanner in `stripPrivateNotes` reads the raw string. Every `<aside`
  // and `</aside` in it must be the tag of an aside the parser also sees. One
  // more is text that only looks like a tag to the scanner, and an attribute
  // value is the place for it. parse5 8 writes `<` there as `&lt;`, which is
  // harmless and not found here, but parse5 7 and older browsers wrote it as it is.
  const stray =
    Math.max(0, (html.match(/<aside\b/gi) ?? []).length - asides) +
    Math.max(0, (html.match(/<\/aside\b/gi) ?? []).length - asides);
  for (let i = 0; i < stray; i += 1) {
    add("aside-in-attribute", "<aside or </aside inside an attribute value");
  }
  return found;
}

/**
 * What `html` has that the editor never writes, minus what `before` already
 * had, as names ready for a message. Counted by kind: an old post that has one
 * odd tag can still be edited, and a second one of the same kind is refused.
 * Pass no `before` to check a text on its own.
 *
 * `html` is read as the string that will be stored. That is the HTML after the
 * parser has written it back, because it is that string which readers' browsers
 * and `stripPrivateNotes` read.
 */
export function findUnsafe(html: string, before = ""): string[] {
  const now = tally(html);
  const old = tally(before);
  const added: string[] = [];
  for (const [key, { label, count }] of now) {
    if (count > (old.get(key)?.count ?? 0)) added.push(label);
  }
  return added;
}

// ---------------------------------------------------------------------------
// Replacements
// ---------------------------------------------------------------------------

/** The HTML as the parser writes it back: every tag closed, every tag in its place. */
export function normalizeHtml(html: string): string {
  return serialize(parse(html));
}

/** How many times `part` occurs in `text`, two occurrences that overlap counted as two. */
function occurrences(text: string, part: string): number {
  let count = 0;
  let at = text.indexOf(part);
  while (at !== -1) {
    count += 1;
    at = text.indexOf(part, at + 1);
  }
  return count;
}

type Replaced = { ok: true; html: string } | { ok: false; error: string };

/**
 * Apply exact text replacements on a text, in order, so that a later one sees
 * the result of an earlier one. Each old text must occur exactly once at its
 * turn. Nothing is applied unless all of them are: a failure returns an error
 * and no HTML. The result is not checked and not rewritten, which is what an
 * HTML post wants; a normal post goes through `applyReplacements`.
 */
export function replaceExactly(
  html: string,
  replacements: { old_text: string; new_text: string }[],
): Replaced {
  let current = html;
  for (const [index, { old_text, new_text }] of replacements.entries()) {
    const which = `Replacement ${index + 1}`;
    if (old_text === "") {
      return { ok: false, error: `${which}: old_text is empty.` };
    }
    const count = occurrences(current, old_text);
    if (count === 0) {
      return {
        ok: false,
        error: `${which}: old_text was not found: "${shorten(old_text)}". Nothing was changed.`,
      };
    }
    if (count > 1) {
      return {
        ok: false,
        error: `${which}: old_text occurs ${count} times, it must occur exactly once: "${shorten(old_text)}". Add more of the text around it. Nothing was changed.`,
      };
    }
    // Cut and join, not String.replace: `$&` and its kin in new_text mean nothing here.
    const at = current.indexOf(old_text);
    current = current.slice(0, at) + new_text + current.slice(at + old_text.length);
  }
  return { ok: true, html: current };
}

/**
 * `replaceExactly` on the stored HTML of a normal post.
 *
 * The safety check runs once, on the whole result against the HTML before the
 * edit. A new text can be harmless alone and unsafe in its place, as `https://`
 * in an `href` that becomes `javascript:`.
 */
export function applyReplacements(
  html: string,
  replacements: { old_text: string; new_text: string }[],
): Replaced {
  if (replacements.length === 0) return { ok: true, html };

  const replaced = replaceExactly(html, replacements);
  if (!replaced.ok) return replaced;

  // The check reads what would be stored, the HTML as the parser writes it
  // back, and not the text as it was typed: a browser parses that string later.
  let stored: string;
  try {
    stored = normalizeHtml(replaced.html);
  } catch {
    // parse5 7 overflowed the stack here. parse5 8 does not, but a throw must
    // still refuse the edit and not reach the caller.
    return {
      ok: false,
      error: "The post HTML is nested too deeply to be written back. Nothing was changed.",
    };
  }
  const unsafe = findUnsafe(stored, html);
  if (unsafe.length > 0) {
    return {
      ok: false,
      error: `The edit adds HTML the editor never writes: ${unsafe.join("; ")}. Nothing was changed.`,
    };
  }
  return { ok: true, html: stored };
}

// ---------------------------------------------------------------------------
// Blocks that Markdown cannot carry
// ---------------------------------------------------------------------------

/**
 * The blocks in a post that are lost when the post is rewritten from Markdown:
 * link cards (a bookmark, an embed, and the first form of the embed) and
 * private notes, one entry for each, in document order. HTML that only shows
 * such a block inside a code block is text, and is not found.
 */
export function blocksWithoutMarkdown(html: string): ("link card" | "private note")[] {
  const found: ("link card" | "private note")[] = [];
  for (const node of nodesOf(parse(html))) {
    if (!isElement(node)) continue;
    const has = (name: string) => attributeOf(node, name) !== undefined;
    if (node.tagName === "a" && has("data-link-card")) found.push("link card");
    else if (node.tagName === "div" && (has("data-link-card") || has("data-youtube-id"))) {
      found.push("link card");
    } else if (node.tagName === "aside" && has("data-private-note")) {
      found.push("private note");
    }
  }
  return found;
}
