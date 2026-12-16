import type {
  Blockquote,
  Code,
  Definition,
  Heading,
  List,
  Paragraph,
  PhrasingContent,
  Root,
  RootContent,
  Table,
  Text,
} from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { findUnsafe, isAllowedImageUrl, isAllowedLinkUrl } from "./stored-html";

/**
 * Markdown to the HTML the `/admin` editor writes, so that the editor opens a
 * post made here and saves it back without a change.
 *
 * This writes the editor's own HTML shape straight from the Markdown tree. It
 * does not run the editor: the extensions carry React views, and running them
 * here would bring a fake DOM into a production route. The proof that the shape
 * is right is in the test, which opens the result with a real editor on
 * `postExtensions` and compares the strings.
 *
 * It runs in a Node route, so it imports no component and no tiptap.
 *
 * Most of the code below exists because the editor is stricter than Markdown:
 *
 * - `code` excludes every other mark on the same text, a link included.
 * - Marks nest in a fixed order (link, bold, italic, strike), whatever the
 *   order in the source.
 * - An image is a block, so it cannot stay inside a paragraph, a heading or a
 *   link.
 * - A line break inside a paragraph is a space, and spaces collapse and are
 *   trimmed at the edges of a block the way ProseMirror reads them.
 * - A list item and a table cell start with a paragraph, and a quote or a
 *   callout holds at least one block.
 */

// ---------------------------------------------------------------------------
// Escaping
// ---------------------------------------------------------------------------

/** A NUL in text is read as the replacement character by an HTML parser. */
const NUL = /\x00/g;
const REPLACEMENT = String.fromCharCode(0xfffd);

/** Text as `innerHTML` writes it. */
function escapeText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\xa0/g, "&nbsp;");
}

/**
 * An attribute value as a current browser writes it. Chrome, Firefox and
 * Safari now write `<` and `>` as entities too, which also keeps `<aside` out
 * of an attribute, where the private note scanner would read it as a tag.
 */
function escapeAttribute(value: string): string {
  return escapeText(value).replace(/"/g, "&quot;");
}

// ---------------------------------------------------------------------------
// Inline content
// ---------------------------------------------------------------------------

type Marks = { link?: string; bold?: boolean; italic?: boolean; strike?: boolean; code?: boolean };

type TextPiece = { kind: "text"; text: string; marks: Marks };
type BreakPiece = { kind: "break"; marks: Marks };
type ImagePiece = { kind: "image"; src: string; alt: string; title: string | null };
type Piece = TextPiece | BreakPiece | ImagePiece;

type Context = {
  note: (line: number | undefined, message: string) => void;
  definitions: Map<string, Definition>;
};

function shorten(value: string): string {
  const flat = value.replace(/\s+/g, " ").trim();
  return flat.length > 60 ? `${flat.slice(0, 57)}...` : flat;
}

function lineOf(node: { position?: { start: { line: number } } }): number | undefined {
  return node.position?.start.line;
}

function text(value: string, marks: Marks): TextPiece {
  return { kind: "text", text: value.replace(NUL, REPLACEMENT), marks };
}

// A tag, a comment, a processing instruction, a declaration or CDATA. An open
// comment with no end runs to the end, as a browser reads it.
const HTML_TOKEN =
  /<!--[\s\S]*?-->|<!--[\s\S]*$|<!\[CDATA\[[\s\S]*?\]\]>|<![A-Za-z][^>]*>|<\?[\s\S]*?\?>|<\/?[A-Za-z][A-Za-z0-9-]*(?:\s+[A-Za-z_:][\w:.-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*\s*\/?>/g;

const LINE_BREAK_TAG = /^<br\s*\/?>$/i;

/**
 * Raw HTML in Markdown. It is never passed through: `<br>` is a line break, a
 * comment leaves nothing, and any other tag stays as visible text so that
 * `Array<string>` in a sentence is not lost.
 */
function htmlPieces(
  value: string,
  startLine: number | undefined,
  marks: Marks,
  context: Context,
): Piece[] {
  const pieces: Piece[] = [];
  let cursor = 0;
  for (const match of value.matchAll(HTML_TOKEN)) {
    const token = match[0];
    const at = match.index ?? 0;
    if (at > cursor) pieces.push(text(value.slice(cursor, at), marks));
    cursor = at + token.length;

    if (token.startsWith("<!") || token.startsWith("<?")) continue;
    if (LINE_BREAK_TAG.test(token)) {
      pieces.push({ kind: "break", marks });
      continue;
    }
    pieces.push(text(token, marks));
    const line = startLine === undefined ? undefined : startLine + countNewlines(value.slice(0, at));
    context.note(line, `the HTML tag ${shorten(token)} has no place in a post and is shown as text`);
  }
  if (cursor < value.length) pieces.push(text(value.slice(cursor), marks));
  return pieces;
}

function countNewlines(value: string): number {
  return (value.match(/\n/g) ?? []).length;
}

function phrasing(nodes: PhrasingContent[], marks: Marks, context: Context): Piece[] {
  const pieces: Piece[] = [];
  for (const node of nodes) {
    switch (node.type) {
      case "text":
        pieces.push(text(node.value, marks));
        break;
      case "strong":
        pieces.push(...phrasing(node.children, { ...marks, bold: true }, context));
        break;
      case "emphasis":
        pieces.push(...phrasing(node.children, { ...marks, italic: true }, context));
        break;
      case "delete":
        pieces.push(...phrasing(node.children, { ...marks, strike: true }, context));
        break;
      case "inlineCode":
        if (marks.link !== undefined) {
          // The editor cannot hold both. The link is the part that matters.
          context.note(
            lineOf(node),
            `a link around code keeps the link and loses the code style: ${shorten(node.value)}`,
          );
          pieces.push(text(node.value, marks));
        } else {
          pieces.push(text(node.value, { code: true }));
        }
        break;
      case "break":
        pieces.push({ kind: "break", marks });
        break;
      case "link":
        pieces.push(...linked(node.children, node.url, lineOf(node), marks, context));
        break;
      case "linkReference": {
        const definition = context.definitions.get(node.identifier);
        pieces.push(
          ...(definition
            ? linked(node.children, definition.url, lineOf(node), marks, context)
            : phrasing(node.children, marks, context)),
        );
        break;
      }
      case "image":
        pieces.push(...picture(node.url, node.alt ?? "", node.title ?? null, node, marks, context));
        break;
      case "imageReference": {
        const definition = context.definitions.get(node.identifier);
        pieces.push(
          ...(definition
            ? picture(definition.url, node.alt ?? "", definition.title ?? null, node, marks, context)
            : [text(node.alt ?? "", marks)]),
        );
        break;
      }
      case "html":
        pieces.push(...htmlPieces(node.value, lineOf(node), marks, context));
        break;
      case "footnoteReference":
        // Registered in `footnoteWarnings`, one warning for each footnote.
        pieces.push(text(`[^${node.label ?? node.identifier}]`, marks));
        break;
      default:
        break;
    }
  }
  return pieces;
}

function linked(
  children: PhrasingContent[],
  url: string,
  line: number | undefined,
  marks: Marks,
  context: Context,
): Piece[] {
  if (isAllowedLinkUrl(url)) return phrasing(children, { ...marks, link: url }, context);
  context.note(
    line,
    `the link to ${shorten(url) || "an empty address"} was removed and its text kept: only http, https, mailto, tel, a path and an anchor are links`,
  );
  return phrasing(children, marks, context);
}

function picture(
  url: string,
  alt: string,
  title: string | null,
  node: { position?: { start: { line: number } } },
  marks: Marks,
  context: Context,
): Piece[] {
  if (!isAllowedImageUrl(url)) {
    context.note(
      lineOf(node),
      `the image ${shorten(url) || "with no address"} was removed and its alt text kept: only http, https and a path are images`,
    );
    return alt ? [text(alt, marks)] : [];
  }
  if (marks.link !== undefined) {
    context.note(lineOf(node), "an image inside a link is shown without the link: the editor cannot link an image");
  }
  return [{ kind: "image", src: url, alt, title: title || null }];
}

// ---------------------------------------------------------------------------
// From pieces to a block's HTML
// ---------------------------------------------------------------------------

const BLANK = /[ \t\r\n\f]/;
const BLANKS = /[ \t\r\n\f]+/g;

function sameMarks(a: Marks, b: Marks): boolean {
  return (
    a.link === b.link &&
    !!a.bold === !!b.bold &&
    !!a.italic === !!b.italic &&
    !!a.strike === !!b.strike &&
    !!a.code === !!b.code
  );
}

/**
 * Whitespace the way ProseMirror reads it from HTML: runs collapse to one
 * space, a space at the start of a block, after a line break or after a space
 * goes, a space at the end goes, and neighbours with the same marks become one
 * run of text.
 */
function normalize(run: (TextPiece | BreakPiece)[]): (TextPiece | BreakPiece)[] {
  const kept: (TextPiece | BreakPiece)[] = [];
  for (const piece of run) {
    if (piece.kind === "break") {
      kept.push(piece);
      continue;
    }
    let value = piece.text.replace(BLANKS, " ");
    const before = kept[kept.length - 1];
    if (
      value.startsWith(" ") &&
      (!before || before.kind === "break" || BLANK.test(before.text.slice(-1)))
    ) {
      value = value.slice(1);
    }
    if (value) kept.push({ kind: "text", text: value, marks: piece.marks });
  }

  const last = kept[kept.length - 1];
  if (last && last.kind === "text") {
    const trimmed = last.text.replace(/[ \t\r\n\f]+$/, "");
    if (trimmed === "") kept.pop();
    else last.text = trimmed;
  }

  const merged: (TextPiece | BreakPiece)[] = [];
  for (const piece of kept) {
    const before = merged[merged.length - 1];
    if (piece.kind === "text" && before?.kind === "text" && sameMarks(before.marks, piece.marks)) {
      before.text += piece.text;
    } else {
      merged.push(piece);
    }
  }
  return merged;
}

type MarkTag = { key: string; open: string; close: string };

/**
 * The marks of a piece, outermost first, in the order the editor nests them.
 * `code` is alone because it excludes every other mark.
 */
function markTags(marks: Marks): MarkTag[] {
  if (marks.code) return [{ key: "code", open: "<code>", close: "</code>" }];
  const tags: MarkTag[] = [];
  if (marks.link !== undefined) {
    tags.push({
      key: `a:${marks.link}`,
      open: `<a target="_blank" rel="noopener noreferrer" class="underline underline-offset-2 cursor-pointer" href="${escapeAttribute(marks.link)}">`,
      close: "</a>",
    });
  }
  if (marks.bold) tags.push({ key: "strong", open: "<strong>", close: "</strong>" });
  if (marks.italic) tags.push({ key: "em", open: "<em>", close: "</em>" });
  if (marks.strike) tags.push({ key: "s", open: "<s>", close: "</s>" });
  return tags;
}

/** Marks shared with the piece before stay open, as the editor's serializer does. */
function renderRun(run: (TextPiece | BreakPiece)[]): string {
  let html = "";
  const open: MarkTag[] = [];
  for (const piece of run) {
    const tags = markTags(piece.marks);
    let keep = 0;
    while (keep < open.length && keep < tags.length && open[keep].key === tags[keep].key) keep += 1;
    while (open.length > keep) html += (open.pop() as MarkTag).close;
    for (let i = keep; i < tags.length; i += 1) {
      html += tags[i].open;
      open.push(tags[i]);
    }
    html += piece.kind === "break" ? "<br>" : escapeText(piece.text);
  }
  while (open.length > 0) html += (open.pop() as MarkTag).close;
  return html;
}

function imageHtml(image: ImagePiece): string {
  const title = image.title ? ` title="${escapeAttribute(image.title)}"` : "";
  return `<img class="rounded-lg border my-4" src="${escapeAttribute(image.src)}" alt="${escapeAttribute(image.alt)}"${title}>`;
}

/**
 * Text with images in it, as blocks: the text before an image, the image, the
 * text after it. A run with no text in it, only spaces or line breaks, leaves
 * nothing. `keepEmpty` is for a table cell, which must hold a paragraph.
 */
function textblock(pieces: Piece[], wrap: (inner: string) => string, keepEmpty = false): string {
  let html = "";
  let run: (TextPiece | BreakPiece)[] = [];
  let wrote = false;

  const flush = () => {
    const kept = normalize(run);
    run = [];
    if (!kept.some((piece) => piece.kind === "text")) return;
    html += wrap(renderRun(kept));
    wrote = true;
  };

  for (const piece of pieces) {
    if (piece.kind === "image") {
      flush();
      html += imageHtml(piece);
      wrote = true;
    } else {
      run.push(piece);
    }
  }
  flush();
  return !wrote && keepEmpty ? wrap("") : html;
}

// ---------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------

/** GitHub has five alert types and the editor four callouts. */
const ALERTS: Record<string, "note" | "tip" | "warning" | "danger"> = {
  NOTE: "note",
  TIP: "tip",
  IMPORTANT: "note",
  WARNING: "warning",
  CAUTION: "danger",
};

const ALERT_MARKER = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\r?\n|$)/i;

/**
 * `> [!NOTE]` on a line of its own starts an alert. Returns the callout kind
 * and the quote's blocks without the marker, or null for an ordinary quote.
 */
function takeAlert(quote: Blockquote): { variant: string; children: Blockquote["children"] } | null {
  const [first, ...rest] = quote.children;
  if (first?.type !== "paragraph") return null;
  const [head, ...tail] = first.children;
  if (head?.type !== "text") return null;
  const match = ALERT_MARKER.exec(head.value);
  if (!match) return null;

  // Text after the marker on the same line is not an alert for GitHub either.
  const endsLine = /\n$/.test(match[0]) || /\r$/.test(match[0]);
  const next = tail[0];
  if (!endsLine && next && next.type !== "break") return null;

  const remaining = head.value.slice(match[0].length);
  const body: PhrasingContent[] = [...(remaining ? [{ ...head, value: remaining }] : []), ...tail];
  if (!remaining && next?.type === "break") body.shift();
  const paragraph: Paragraph = { ...first, children: body };
  return {
    variant: ALERTS[match[1].toUpperCase()],
    children: body.length > 0 ? [paragraph, ...rest] : rest,
  };
}

const LANGUAGE = /^[A-Za-z0-9_+#.-]+$/;

function codeBlock(node: Code, context: Context): string {
  let language = "";
  if (node.lang) {
    if (LANGUAGE.test(node.lang)) language = node.lang.toLowerCase();
    else context.note(lineOf(node), `the code language ${shorten(node.lang)} was ignored`);
  }
  const open = language ? `<pre><code class="language-${escapeAttribute(language)}">` : "<pre><code>";
  return `${open}${escapeText(node.value.replace(NUL, REPLACEMENT))}</code></pre>`;
}

function listHtml(node: List, context: Context): string {
  const start = node.ordered && node.start != null && node.start !== 1 ? ` start="${node.start}"` : "";
  const tag = node.ordered ? "ol" : "ul";
  let taskNoted = false;

  const items = node.children.map((item) => {
    let children: RootContent[] = item.children;
    if (item.checked !== null && item.checked !== undefined) {
      if (!taskNoted) {
        taskNoted = true;
        context.note(
          lineOf(item),
          "task list items have no checkbox in the editor: [ ] and [x] are kept as text",
        );
      }
      children = withPrefix(children, item.checked ? "[x] " : "[ ] ");
    }
    const inner = blocks(children, context);
    // A list item starts with a paragraph, and the editor would write one.
    return `<li>${inner.startsWith("<p>") ? inner : `<p></p>${inner}`}</li>`;
  });
  return `<${tag}${start}>${items.join("")}</${tag}>`;
}

/** The blocks with `prefix` at the start of the first paragraph, or in a new one. */
function withPrefix(children: RootContent[], prefix: string): RootContent[] {
  const [first, ...rest] = children;
  const prefixNode: Text = { type: "text", value: prefix };
  if (first?.type === "paragraph") {
    return [{ ...first, children: [prefixNode, ...first.children] }, ...rest];
  }
  return [{ type: "paragraph", children: [{ ...prefixNode, value: prefix.trimEnd() }] }, ...children];
}

function tableHtml(node: Table, context: Context): string {
  const columns = node.children[0]?.children.length ?? 0;
  if (columns === 0) return "";
  const minWidth = 25;
  const cols = `<col style="min-width: ${minWidth}px;">`.repeat(columns);

  const rows = node.children.map((row, rowIndex) => {
    const tag = rowIndex === 0 ? "th" : "td";
    const cells: string[] = [];
    // Rows with fewer cells are padded and rows with more are cut, as GitHub does.
    for (let column = 0; column < columns; column += 1) {
      const cell = row.children[column];
      const inner = textblock(
        cell ? phrasing(cell.children, {}, context) : [],
        (content) => `<p>${content}</p>`,
        true,
      );
      cells.push(`<${tag} colspan="1" rowspan="1">${inner}</${tag}>`);
    }
    return `<tr>${cells.join("")}</tr>`;
  });

  return (
    `<div class="tableWrapper"><table style="min-width: ${minWidth * columns}px;">` +
    `<colgroup>${cols}</colgroup><tbody>${rows.join("")}</tbody></table></div>`
  );
}

function headingHtml(node: Heading, context: Context): string {
  let level = node.depth;
  if (level > 3) {
    context.note(lineOf(node), `heading ${level} became heading 3: the editor has headings 1 to 3`);
    level = 3;
  }
  return textblock(phrasing(node.children, {}, context), (inner) => `<h${level}>${inner}</h${level}>`);
}

function block(node: RootContent, context: Context): string {
  switch (node.type) {
    case "paragraph":
      return textblock(phrasing(node.children, {}, context), (inner) => `<p>${inner}</p>`);
    case "heading":
      return headingHtml(node, context);
    case "blockquote": {
      const alert = takeAlert(node);
      const inner = blocks(alert ? alert.children : node.children, context) || "<p></p>";
      return alert
        ? `<div class="callout callout-${alert.variant}" data-callout="${alert.variant}">${inner}</div>`
        : `<blockquote>${inner}</blockquote>`;
    }
    case "list":
      return listHtml(node, context);
    case "code":
      return codeBlock(node, context);
    case "thematicBreak":
      return "<hr>";
    case "table":
      return tableHtml(node, context);
    case "html":
      return textblock(
        htmlPieces(node.value, lineOf(node), {}, context),
        (inner) => `<p>${inner}</p>`,
      );
    case "footnoteDefinition":
      // A footnote has no place in the editor, so its text stays where it was written.
      return blocks(withPrefix(node.children, `[^${node.label ?? node.identifier}]: `), context);
    case "definition":
      return "";
    default: {
      const loose = node as { type: string; value?: unknown };
      if (typeof loose.value !== "string") return "";
      context.note(lineOf(node), `${loose.type} has no place in a post and is shown as text`);
      return textblock([text(loose.value, {})], (inner) => `<p>${inner}</p>`);
    }
  }
}

function blocks(nodes: RootContent[], context: Context): string {
  return nodes.map((node) => block(node, context)).join("");
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

type Walkable = { type: string; children?: Walkable[]; position?: { start: { line: number } } };

function walk(node: Walkable, visit: (node: Walkable) => void): void {
  visit(node);
  for (const child of node.children ?? []) walk(child, visit);
}

const parser = unified()
  .use(remarkParse)
  // `~x~` is left alone: it is a tilde in prose far more often than a strike.
  .use(remarkGfm, { singleTilde: false });

/**
 * Turn Markdown into post HTML for the editor, with a warning for each thing
 * that had to become something else. Clean Markdown gives no warnings.
 */
export function markdownToPostHtml(markdown: string): { html: string; warnings: string[] } {
  const root = parser.parse(markdown) as Root;

  const notes: { line: number; message: string }[] = [];
  const context: Context = {
    note: (line, message) => notes.push({ line: line ?? 0, message }),
    definitions: new Map(),
  };

  // Footnotes: one warning for each, wherever it is used or defined.
  const footnotes = new Map<string, { label: string; used?: number; defined?: number }>();
  walk(root as Walkable, (node) => {
    const known = node as Walkable & { identifier?: string; label?: string | null; url?: string };
    if (node.type === "definition" && known.identifier) {
      context.definitions.set(known.identifier, node as unknown as Definition);
    } else if (node.type === "footnoteReference" || node.type === "footnoteDefinition") {
      const id = known.identifier ?? "";
      const entry = footnotes.get(id) ?? { label: known.label ?? id };
      const line = node.position?.start.line;
      if (node.type === "footnoteReference") entry.used ??= line;
      else entry.defined ??= line;
      footnotes.set(id, entry);
    }
  });
  for (const { label, used, defined } of footnotes.values()) {
    const where = [used && `used at line ${used}`, defined && `defined at line ${defined}`]
      .filter(Boolean)
      .join(", ");
    context.note(
      used ?? defined,
      `the footnote [^${label}] (${where}) has no place in the editor and became plain text`,
    );
  }

  const html = blocks(root.children, context);

  // The same check that guards an edit. The converter writes only what the
  // editor writes, so this is a stop for the day it stops being true.
  const unsafe = findUnsafe(html);
  if (unsafe.length > 0) {
    throw new Error(`The converted post holds HTML the editor never writes: ${unsafe.join("; ")}.`);
  }

  const warnings = notes
    .map((note, index) => ({ ...note, index }))
    .sort((a, b) => a.line - b.line || a.index - b.index)
    .map(({ line, message }) => (line > 0 ? `line ${line}: ${message}` : message));
  return { html, warnings };
}
