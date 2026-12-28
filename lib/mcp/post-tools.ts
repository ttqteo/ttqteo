import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { GUIDE_SERIES } from "@/lib/guides";
import { HTML_POST_MAX_BYTES, htmlPostBytes, toPostFormat } from "@/lib/html-post";
import { markdownToPostHtml } from "@/lib/markdown-to-post-html";
import type { PostToolContext } from "@/lib/mcp/server";
import type { UnifiedPost } from "@/lib/posts";
import {
  gaveNoAnswer,
  insertPost,
  updatePost,
  type PostPatch,
  type PostRow,
  type PostWrite,
} from "@/lib/post-store";
import { refreshPublicPages } from "@/lib/public-cache";
import { applyReplacements, blocksWithoutMarkdown, replaceExactly } from "@/lib/stored-html";
import { safeFetch } from "@/lib/supabase-safe-fetch";
import { listMdxSlugs } from "@/lib/sync-mdx-supabase";
import { hrefForPost, parseTags } from "@/lib/tags";

/**
 * The six tools that read and write the rows of the `blogs` table. Every query
 * goes through `context.supabase`, which carries the caller's token, so the
 * table policy judges each one as the caller.
 *
 * Rules that hold for all of them:
 * - a tool reads before it writes, so a sleeping database is reported at the
 *   read, before anything is written;
 * - reads have a timer (`safeFetch`), writes have none, because a write that
 *   timed out may still land;
 * - a write goes against the `updated_at` of the row the tool read, so a save
 *   from an old `/admin` tab that lands in between is not overwritten;
 * - a deleted post is "not found" to every tool.
 */

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

type ToolResult = { content: { type: "text"; text: string }[]; isError?: true };

/** The value as JSON text. Clients that read `content` get all of it. */
function ok(value: unknown): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

function fail(message: string): ToolResult {
  return { isError: true, content: [{ type: "text", text: message }] };
}

const WAKING_UP = "The database is waking up. Try again in a few seconds.";

// ---------------------------------------------------------------------------
// What the descriptions say
// ---------------------------------------------------------------------------

/** One line for each series: its tag, which is also its address, and its section keys. */
const SERIES_LINES = GUIDE_SERIES.map(
  (series) => `- ${series.tag}: sections ${series.sections.map((section) => section.key).join(", ")}`,
).join("\n");

const SLUG_RULES =
  'A slug is lowercase letters, digits and "-", in parts split by "/". An article uses yyyy/mm/dd/name, for example 2026/12/16/my-post. A guide uses a single part, for example java-memory-model.';

const BODY_RULES =
  "Do not repeat the title as a heading in the Markdown: the page shows the title itself.";

const GUIDE_RULES = `A guide needs a series tag in \`tags\` to have a public page, and a guide_section from that series: a guide without a series tag has no public page. The series tags and their section keys:\n${SERIES_LINES}`;

/** What a page needs to know about where it runs. */
const HTML_RULES = [
  "An HTML post is a whole page with its own CSS and JavaScript, stored and served exactly as sent. It is always an article, and its format is set when it is created and never changes.",
  "The page runs sandboxed in a frame under the site's 56px bar, so:",
  "- it needs its own viewport meta tag and its own heading: the site shows no title, date or tags around it;",
  "- localStorage and IndexedDB throw, so catch the error;",
  "- an embedded YouTube player stays black, so show a picture that links to the video in a new tab;",
  '- a link to another page needs target="_top" or target="_blank", or it opens inside the frame. In-page links work;',
  "- the first script may see a width of 0, so a page that measures itself does it on resize or with a ResizeObserver.",
  `The limit is ${HTML_POST_MAX_BYTES / 1024 / 1024} MB. Link to images by their address instead of embedding them.`,
].join("\n");

const CREATE_DESCRIPTION = [
  "Creates a new post. Send `markdown` for a normal post or `html` for an HTML post, exactly one of the two. The post is always a draft: this tool cannot publish, call publish_post for that.",
  SLUG_RULES,
  "The slug must be new: a post in the trash and an MDX post of the site keep their slugs.",
  BODY_RULES,
  "Returns edit_url, url, format, is_published and updated_at, and a warning for each thing in the Markdown that the editor has no place for.",
  HTML_RULES,
  GUIDE_RULES,
].join("\n\n");

const UPDATE_DESCRIPTION = [
  "Changes a post, a draft or a live one. Only the fields that are sent change; the others keep their value. Returns the old values of the fields that were sent, under `previous`.",
  "To change the text, send only one of `markdown` (a normal post: the whole post is rewritten), `html` (an HTML post: the whole page is replaced) or `replacements` (either kind: exact edits of the stored HTML, in order; each old_text must occur exactly once at its turn, or nothing is written). Read the post with get_post first to see its format and its HTML.",
  "`markdown` is refused when the post holds a link card or a private note, which Markdown cannot carry, unless accept_loss is true.",
  "Send expected_updated_at, the updated_at of your last read or write, to refuse the edit when the post changed since. Without it the tool still never overwrites a save that lands between its own read and write.",
  SLUG_RULES,
  BODY_RULES,
  "This tool cannot publish: use publish_post and unpublish_post.",
  HTML_RULES,
  GUIDE_RULES,
].join("\n\n");

// ---------------------------------------------------------------------------
// Inputs. Strict objects: a field that is not listed is an error.
// ---------------------------------------------------------------------------

const SLUG_PATTERN = /^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/;

const refField = z.string().min(1).describe("The post's id or its slug.");

const fields = {
  title: z.string().min(1).max(300).describe("The title of the post."),
  slug: z
    .string()
    .min(1)
    .max(200)
    .regex(SLUG_PATTERN, 'Use lowercase letters, digits and "-", in parts split by "/".')
    .describe(SLUG_RULES),
  description: z
    .string()
    .nullable()
    .describe("A short summary for the post list and search results. An empty text or null clears it."),
  markdown: z.string().min(1).describe("Normal posts only: the text of the post, as Markdown."),
  html: z.string().min(1).describe("HTML posts only: the whole page, stored exactly as sent."),
  tags: z
    .array(z.string())
    .max(30)
    .describe("The tags of the post. A guide needs a series tag. An empty list clears them."),
  type: z.enum(["article", "guide"]).describe('"article" (the default) or "guide".'),
  guide_section: z
    .string()
    .nullable()
    .describe("Guides only: the section key within the series. An empty text or null clears it."),
  guide_order: z
    .number()
    .int()
    .nullable()
    .describe("Guides only: the place of the chapter within its section. null clears it."),
};

const createInput = z.strictObject({
  title: fields.title,
  slug: fields.slug,
  markdown: fields.markdown.optional(),
  html: fields.html.optional(),
  description: fields.description.optional(),
  tags: fields.tags.optional(),
  type: fields.type.optional(),
  guide_section: fields.guide_section.optional(),
  guide_order: fields.guide_order.optional(),
});

const updateInput = z.strictObject({
  post: refField,
  title: fields.title.optional(),
  slug: fields.slug.optional(),
  description: fields.description.optional(),
  markdown: fields.markdown.optional(),
  html: fields.html.optional(),
  tags: fields.tags.optional(),
  type: fields.type.optional(),
  guide_section: fields.guide_section.optional(),
  guide_order: fields.guide_order.optional(),
  replacements: z
    .array(
      z.strictObject({
        old_text: z.string().min(1).describe("Text of the stored HTML that occurs exactly once."),
        new_text: z.string().describe("What takes its place. It may be empty."),
      }),
    )
    .min(1)
    .optional()
    .describe("Exact text replacements on the stored HTML, applied in order."),
  accept_loss: z
    .boolean()
    .optional()
    .describe("With markdown: allow it to drop the link cards and private notes of the post."),
  expected_updated_at: z
    .string()
    .min(1)
    .optional()
    .describe("The updated_at you last saw. The edit is refused if the post has another."),
});

const refInput = z.strictObject({ post: refField });
const noInput = z.strictObject({});

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

type Read<T> = { ok: true; data: T } | { ok: false; message: string; code?: string };
type DbAnswer = { data: unknown; error: { message: string; code?: string } | null };

/**
 * One read, with the timer. Its timeout, a failed connection and an answer that
 * is not the database's all give "waking up": nothing was read, and nothing is
 * written after it.
 */
async function read<T>(query: () => PromiseLike<DbAnswer>): Promise<Read<T>> {
  const answer = await safeFetch(async () => await query());
  if (!answer.success) return { ok: false, message: WAKING_UP };
  const { data, error } = answer.data;
  if (error) {
    if (gaveNoAnswer(error)) return { ok: false, message: WAKING_UP };
    return {
      ok: false,
      code: error.code,
      message: `The database could not read the posts: ${shorten(error.message)}. Try again, and log in again if it keeps failing.`,
    };
  }
  return { ok: true, data: data as T };
}

function shorten(text: string): string {
  return text.length > 200 ? `${text.slice(0, 200)}...` : text;
}

/** Postgres: invalid_text_representation, which an id that is not a UUID gives. */
const INVALID_TEXT = "22P02";

/** The post whose slug or id is `ref`, unless it is in the trash. */
async function findPost(
  context: PostToolContext,
  ref: string,
): Promise<{ post: PostRow } | { error: ToolResult }> {
  for (const column of ["slug", "id"] as const) {
    const found = await read<PostRow[]>(() =>
      context.supabase.from("blogs").select("*").eq(column, ref).is("deleted_at", null).limit(1),
    );
    if (!found.ok) {
      // A slug is never a UUID, so asking for it as an id is no failure.
      if (column === "id" && found.code === INVALID_TEXT) continue;
      return { error: fail(found.message) };
    }
    if (found.data[0]) return { post: found.data[0] };
  }
  return { error: fail(`No post has the slug or id "${shorten(ref)}". Call list_posts to see the posts.`) };
}

/**
 * Why `slug` cannot be used for the post `exceptId` (none for a new post), or
 * null when it can. An MDX post owns its slug, because the next deploy moves a
 * database post with the same slug to the trash. The database holds a slug for
 * a post in the trash too.
 */
async function slugProblem(
  context: PostToolContext,
  slug: string,
  exceptId?: string,
): Promise<string | null> {
  if ((await listMdxSlugs()).includes(slug)) {
    return `The slug "${slug}" belongs to an MDX post of the site. Choose another slug.`;
  }
  const found = await read<{ id: string; deleted_at: string | null }[]>(() =>
    context.supabase.from("blogs").select("id, deleted_at").eq("slug", slug).limit(1),
  );
  if (!found.ok) return found.message;
  const holder = found.data[0];
  if (!holder || holder.id === exceptId) return null;
  return holder.deleted_at
    ? `The slug "${slug}" is held by a post in the trash. Choose another slug.`
    : `The slug "${slug}" is already used by another post. Choose another slug.`;
}

// ---------------------------------------------------------------------------
// Shapes of what is returned
// ---------------------------------------------------------------------------

/** The tags as the row stores them, one text joined by commas. */
function splitTags(raw: string | null): string[] {
  return raw ? raw.split(",").map((tag) => tag.trim()).filter(Boolean) : [];
}

/** One text for the column, in the form the site reads: lowercase, no repeats, `, ` between. */
function joinTags(tags: string[]): string | null {
  const clean = parseTags(tags.join(","));
  return clean.length > 0 ? clean.join(", ") : null;
}

/** An empty text means "nothing" for a text field, and is stored as null. */
function textOrNull(value: string | null): string | null {
  return value === null || value.trim() === "" ? null : value;
}

function links(origin: string, post: PostRow) {
  const asPost = {
    id: post.id,
    slug: post.slug,
    title: post.title,
    type: post.type === "guide" ? "guide" : "article",
    isPublished: post.is_published,
    source: "supabase",
    createdAt: post.created_at,
    updatedAt: post.updated_at,
    tags: post.tags ?? undefined,
  } satisfies UnifiedPost;
  return {
    edit_url: `${origin}/admin/edit/${post.id}`,
    url: `${origin}${hrefForPost(asPost)}`,
  };
}

/** What every write returns about the post: both links, the state and the new version. */
function summary(origin: string, post: PostRow) {
  return {
    id: post.id,
    slug: post.slug,
    title: post.title,
    type: post.type,
    format: toPostFormat(post.format),
    is_published: post.is_published,
    updated_at: post.updated_at,
    ...links(origin, post),
  };
}

// ---------------------------------------------------------------------------
// Rules of the two kinds of post
// ---------------------------------------------------------------------------

/** A text that starts with a doctype or an `<html>` tag, after spaces and comments. */
const WHOLE_PAGE = /^(?:\s|<!--(?:(?!-->)[\s\S])*-->)*<(?:!doctype\b|html[\s/>])/i;

const PAGE_AS_MARKDOWN =
  "The markdown is a whole HTML page. For a page with its own CSS and JavaScript, create an HTML post: call create_draft with `html`. A normal post takes Markdown or `replacements`, and cannot be turned into an HTML post.";

const MARKDOWN_FOR_HTML_POST =
  "This is an HTML post, which Markdown cannot write. Send the whole page in `html`, or change parts of it with `replacements`.";

const HTML_FOR_NORMAL_POST =
  "This is a normal post, which does not take `html`. Send `markdown` to rewrite it, or `replacements` to change parts of it. For a whole HTML page, create a new post with create_draft and `html`.";

const HTML_POST_AS_GUIDE = 'An HTML post is always an article. Send type "article", or leave type out.';

const NO_FORMAT_COLUMN =
  "The database has no format column yet, so it cannot hold an HTML post. The owner has to run supabase/add_blogs_format_column.sql in Supabase first.";

/** Why the content of an HTML post cannot be stored, or null when it can. */
function sizeProblem(html: string): string | null {
  const bytes = htmlPostBytes(html);
  if (bytes <= HTML_POST_MAX_BYTES) return null;
  return `The HTML is ${bytes} bytes, and the limit is ${HTML_POST_MAX_BYTES / 1024 / 1024} MB (${HTML_POST_MAX_BYTES} bytes). Upload the images with the image button of the writing page in /admin and link to them, instead of embedding them in the page.`;
}

/** Things worth saying about a guide that the editor accepts but the site cannot show well. */
function guideWarnings(post: Pick<PostRow, "type" | "tags" | "guide_section">): string[] {
  if (post.type !== "guide") return [];
  const tags = parseTags(post.tags);
  const series = GUIDE_SERIES.find((candidate) => tags.includes(candidate.tag));
  if (!series) {
    const names = GUIDE_SERIES.map((candidate) => candidate.tag).join(", ");
    return [`This guide has no series tag (${names}), so it has no public page. Add one to its tags.`];
  }
  const keys = series.sections.map((section) => section.key);
  if (!post.guide_section || !keys.includes(post.guide_section)) {
    return [
      `guide_section ${post.guide_section ? `"${post.guide_section}"` : "is not set, and it"} is not a section of ${series.tag} (${keys.join(", ")}), so the chapter is listed under Other.`,
    ];
  }
  return [];
}

/** Marks the public pages stale. The post is saved by now, so a failure here is a warning. */
function refresh(warnings: string[]): void {
  try {
    refreshPublicPages();
  } catch (error) {
    console.error("[mcp] could not refresh the public pages:", error instanceof Error ? error.message : "");
    warnings.push(
      "The post was saved, but the public pages could not be refreshed. They catch up when their cache expires.",
    );
  }
}

function changedSince(updatedAt: string): ToolResult {
  return fail(
    `The post changed since it was read (its updated_at is now ${updatedAt}). Read it again with get_post, then repeat the edit.`,
  );
}

/** The tool error for a write that did not go through. Never a success. */
function writeFailure(write: Exclude<PostWrite, { status: "ok" }>, how: "create" | "update"): ToolResult {
  switch (write.status) {
    case "conflict":
      return changedSince(write.updatedAt);
    case "not_found":
      return fail("The post no longer exists. Call list_posts to see the posts.");
    case "slug_taken":
      return fail("That slug is already used by another post, one in the trash included. Choose another slug.");
    case "refused":
      return fail(
        "The database refused the write, because this login does not carry the admin claim that the posts table needs. Log in again as the admin (see docs/claude-post-mcp.md).",
      );
    case "error":
      // What PostgREST says to a write that names a column it does not have.
      if (write.message.includes("'format' column")) return fail(NO_FORMAT_COLUMN);
      if (write.connection) {
        // The request may have reached the database before the connection broke.
        return fail(
          `The connection failed during the write, so the post may have been saved. ${
            how === "create"
              ? "Read it with get_post, by its slug, before trying again."
              : "Read the post again with get_post before trying again."
          }`,
        );
      }
      return fail(`The database rejected the write: ${shorten(write.message)}. Fix the input, or try again later.`);
  }
}

function lostBlocks(blocks: ("link card" | "private note")[]): string {
  const count = (kind: string) => blocks.filter((block) => block === kind).length;
  return [
    count("link card") > 0 && `${count("link card")} link card(s)`,
    count("private note") > 0 && `${count("private note")} private note(s)`,
  ]
    .filter(Boolean)
    .join(" and ");
}

/** The Markdown as HTML, or the reason it cannot be. */
function convert(markdown: string): { html: string; warnings: string[] } | { error: string } {
  try {
    return markdownToPostHtml(markdown);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown error";
    return { error: `The Markdown could not be converted: ${shorten(reason)}. Simplify it and try again.` };
  }
}

// ---------------------------------------------------------------------------
// The tools
// ---------------------------------------------------------------------------

const LIST_COLUMNS =
  "id, slug, title, description, type, tags, is_published, guide_section, guide_order, created_at, updated_at";

/** Postgres: undefined_column. */
const UNDEFINED_COLUMN = "42703";

export function registerPostTools(server: McpServer, context: PostToolContext): void {
  const { supabase, userId, origin } = context;

  server.registerTool(
    "list_posts",
    {
      description:
        "Lists the posts of the site, the most recently changed first, with id, slug, title, type, format (normal or html), tags, published state and dates. It has no content: use get_post for that. Posts in the trash are left out.",
      inputSchema: noInput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const list = (columns: string) =>
        read<Omit<PostRow, "content" | "deleted_at">[]>(() =>
          supabase.from("blogs").select(columns).is("deleted_at", null).order("updated_at", { ascending: false }),
        );
      let found = await list(`${LIST_COLUMNS}, format`);
      // Until the SQL file is run there is no column, and every post is normal.
      if (!found.ok && found.code === UNDEFINED_COLUMN && found.message.includes("format")) {
        found = await list(LIST_COLUMNS);
      }
      if (!found.ok) return fail(found.message);
      return ok({
        posts: found.data.map((post) => ({
          ...post,
          format: toPostFormat(post.format),
          tags: splitTags(post.tags),
        })),
      });
    },
  );

  server.registerTool(
    "get_post",
    {
      description:
        "Returns one post by its id or slug, with its format (normal or html), its stored HTML in `html` (the form `replacements` in update_post work on), its links and its updated_at.",
      inputSchema: refInput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ post: ref }) => {
      const found = await findPost(context, ref);
      if ("error" in found) return found.error;
      const { post } = found;
      return ok({
        ...summary(origin, post),
        description: post.description,
        tags: splitTags(post.tags),
        guide_section: post.guide_section,
        guide_order: post.guide_order,
        created_at: post.created_at,
        html: post.content ?? "",
      });
    },
  );

  server.registerTool(
    "create_draft",
    {
      description: CREATE_DESCRIPTION,
      inputSchema: createInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (args) => {
      const title = args.title.trim();
      if (title === "") return fail("The title is empty. Send a title.");

      if ((args.markdown === undefined) === (args.html === undefined)) {
        return fail("Send either markdown, for a normal post, or html, for an HTML post: exactly one of the two.");
      }
      let content: { html: string; warnings: string[] };
      if (args.markdown !== undefined) {
        if (WHOLE_PAGE.test(args.markdown)) return fail(PAGE_AS_MARKDOWN);
        const converted = convert(args.markdown);
        if ("error" in converted) return fail(converted.error);
        content = converted;
      } else {
        if (args.type === "guide") return fail(HTML_POST_AS_GUIDE);
        const tooBig = sizeProblem(args.html!);
        if (tooBig) return fail(tooBig);
        content = { html: args.html!, warnings: [] };
      }

      const problem = await slugProblem(context, args.slug);
      if (problem) return fail(problem);

      const write = await insertPost(supabase, userId, {
        slug: args.slug,
        title,
        content: content.html,
        ...(args.html !== undefined ? { format: "html" as const } : {}),
        type: args.type ?? "article",
        ...(args.description !== undefined ? { description: textOrNull(args.description) } : {}),
        ...(args.tags !== undefined ? { tags: joinTags(args.tags) } : {}),
        ...(args.guide_section !== undefined ? { guide_section: textOrNull(args.guide_section) } : {}),
        ...(args.guide_order !== undefined ? { guide_order: args.guide_order } : {}),
      });
      if (write.status !== "ok") return writeFailure(write, "create");

      // A draft is not seen by readers, so no page is refreshed.
      return ok({
        ...summary(origin, write.post),
        warnings: [...content.warnings, ...guideWarnings(write.post)],
      });
    },
  );

  server.registerTool(
    "update_post",
    {
      description: UPDATE_DESCRIPTION,
      inputSchema: updateInput,
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async (args) => {
      const { post: ref, markdown, html, replacements, accept_loss: acceptLoss, expected_updated_at: expected } = args;

      const texts = [markdown, html, replacements].filter((text) => text !== undefined).length;
      if (texts > 1) {
        return fail(
          "Send only one of markdown, html or replacements: either markdown or html rewrites the whole post, or replacements change parts of it.",
        );
      }
      const sent = (["title", "slug", "description", "tags", "type", "guide_section", "guide_order"] as const).filter(
        (key) => args[key] !== undefined,
      );
      if (sent.length === 0 && texts === 0) {
        return fail(
          "Nothing to change. Send at least one of title, slug, description, tags, type, guide_section, guide_order, markdown, html or replacements.",
        );
      }
      if (args.title !== undefined && args.title.trim() === "") return fail("The title is empty. Send a title.");

      const found = await findPost(context, ref);
      if ("error" in found) return found.error;
      const { post: row } = found;

      if (expected !== undefined && expected !== row.updated_at) return changedSince(row.updated_at);

      const isHtmlPost = toPostFormat(row.format) === "html";
      if (isHtmlPost && markdown !== undefined) return fail(MARKDOWN_FOR_HTML_POST);
      if (markdown !== undefined && WHOLE_PAGE.test(markdown)) return fail(PAGE_AS_MARKDOWN);
      if (!isHtmlPost && html !== undefined) return fail(HTML_FOR_NORMAL_POST);
      if (isHtmlPost && args.type === "guide") return fail(HTML_POST_AS_GUIDE);
      const converted = markdown !== undefined ? convert(markdown) : undefined;
      if (converted && "error" in converted) return fail(converted.error);

      const warnings: string[] = converted ? [...converted.warnings] : [];
      const patch: PostPatch = {};

      if (args.slug !== undefined && args.slug !== row.slug) {
        const problem = await slugProblem(context, args.slug, row.id);
        if (problem) return fail(problem);
        if (row.is_published) {
          warnings.push(`The address of a live post changed, so its old link ${links(origin, row).url} no longer works.`);
        }
      }
      if (args.title !== undefined) patch.title = args.title.trim();
      if (args.slug !== undefined) patch.slug = args.slug;
      if (args.description !== undefined) patch.description = textOrNull(args.description);
      if (args.tags !== undefined) patch.tags = joinTags(args.tags);
      if (args.type !== undefined) patch.type = args.type;
      if (args.guide_section !== undefined) patch.guide_section = textOrNull(args.guide_section);
      if (args.guide_order !== undefined) patch.guide_order = args.guide_order;

      if (converted && "html" in converted) {
        const lost = blocksWithoutMarkdown(row.content ?? "");
        if (lost.length > 0) {
          if (!acceptLoss) {
            return fail(
              `This post holds ${lostBlocks(lost)} that Markdown cannot carry, and rewriting the whole text would delete them. Use replacements to change part of the post, or send accept_loss: true to drop them.`,
            );
          }
          warnings.push(`${lostBlocks(lost)} dropped, as accept_loss allowed.`);
        }
        patch.content = converted.html;
      }
      if (html !== undefined) patch.content = html;
      if (replacements !== undefined) {
        const apply = isHtmlPost ? replaceExactly : applyReplacements;
        const applied = apply(row.content ?? "", replacements);
        if (!applied.ok) return fail(applied.error);
        patch.content = applied.html;
      }
      if (isHtmlPost && typeof patch.content === "string") {
        const tooBig = sizeProblem(patch.content);
        if (tooBig) return fail(tooBig);
      }

      const write = await updatePost(supabase, row.id, patch, row.updated_at);
      if (write.status !== "ok") return writeFailure(write, "update");

      const { post } = write;
      warnings.push(...guideWarnings(post));
      if (post.is_published && !post.deleted_at) refresh(warnings);

      // The old values of the fields that were sent, under the names of this tool.
      // For markdown, html and replacements that is the old stored HTML.
      const previous: Record<string, unknown> = {};
      if (args.title !== undefined) previous.title = row.title;
      if (args.slug !== undefined) previous.slug = row.slug;
      if (args.description !== undefined) previous.description = row.description;
      if (args.tags !== undefined) previous.tags = splitTags(row.tags);
      if (args.type !== undefined) previous.type = row.type;
      if (args.guide_section !== undefined) previous.guide_section = row.guide_section;
      if (args.guide_order !== undefined) previous.guide_order = row.guide_order;
      if (markdown !== undefined) previous.markdown = row.content ?? "";
      if (html !== undefined) previous.html = row.content ?? "";
      if (replacements !== undefined) previous.replacements = row.content ?? "";

      return ok({ ...summary(origin, post), previous, warnings });
    },
  );

  const setPublished = (published: boolean) => async ({ post: ref }: { post: string }) => {
    const found = await findPost(context, ref);
    if ("error" in found) return found.error;
    const { post: row } = found;

    if (published && toPostFormat(row.format) === "html" && !row.content?.trim()) {
      return fail("This HTML post is empty, so it is not published. Send its page in `html` with update_post first.");
    }

    const write = await updatePost(supabase, row.id, { is_published: published }, row.updated_at);
    if (write.status !== "ok") return writeFailure(write, "update");

    const warnings: string[] = published ? guideWarnings(write.post) : [];
    // Readers saw the post, or no longer see it: either way their pages are stale.
    refresh(warnings);
    return ok({ ...summary(origin, write.post), previous: { is_published: row.is_published }, warnings });
  };

  server.registerTool(
    "publish_post",
    {
      description:
        "Publishes a post, so readers can see it. Read the post with get_post first: this is the step that makes its text public. Fails when the post changed since this tool read it.",
      inputSchema: refInput,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    setPublished(true),
  );

  server.registerTool(
    "unpublish_post",
    {
      description: "Takes a post back to a draft, so readers no longer see it. The text is kept.",
      inputSchema: refInput,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    setPublished(false),
  );
}
