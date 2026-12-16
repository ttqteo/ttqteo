import { bareDateParts } from "@/lib/display-date";
import type { BlogMdxFrontmatter } from "@/lib/markdown";
import type { PostType, UnifiedPost } from "@/lib/posts";
import { stringToDate } from "@/lib/utils";

/**
 * The single place a stored type becomes a `PostType`, for both MDX
 * frontmatter and Supabase rows.
 *
 * `post`, `reading`, `paper` and `note` are the values written before the two
 * kinds were collapsed. Mapping them here means neither the database nor the
 * existing frontmatter has to be rewritten, and anything unrecognised is an
 * article rather than an error.
 */
const LEGACY_ARTICLE_TYPES = ["post", "reading", "paper", "note"];

export const normalizeType = (t: unknown): PostType => {
  if (t === "guide") return "guide";
  if (t === "article" || LEGACY_ARTICLE_TYPES.includes(t as string)) {
    return "article";
  }
  return "article";
};

/**
 * A frontmatter date as an ISO timestamp. A bare date (`2025-05-31`, or the
 * legacy `31-05-2025`) names a calendar day, so it becomes UTC midnight of those
 * digits: the lists read every timestamp in UTC, and local midnight would show
 * the day before on a machine east of UTC. A value with a time is an instant and
 * keeps `stringToDate`.
 */
function frontmatterIso(value: string): string {
  const bare = bareDateParts(value);
  if (bare) {
    return new Date(Date.UTC(bare.year, bare.month - 1, bare.day)).toISOString();
  }
  return stringToDate(value).toISOString();
}

/**
 * Frontmatter → listing row. Kept free of the Supabase clients in `lib/posts`
 * so it stays a pure, testable mapping.
 */
export function toUnifiedMdxPost(
  blog: BlogMdxFrontmatter & { slug: string },
): UnifiedPost {
  const createdIso = frontmatterIso(blog.date);
  const updated = blog.updated?.trim();
  // An empty `description:` in frontmatter is "not written yet", not a subtitle.
  const description = blog.description?.trim() || undefined;

  return {
    id: `mdx-${blog.slug}`,
    slug: blog.slug,
    title: blog.title,
    description,
    type: normalizeType(blog.type),
    isPublished: !!blog.isPublished,
    source: "mdx",
    createdAt: createdIso,
    updatedAt: updated ? frontmatterIso(updated) : createdIso,
    deletedAt: null,
    tags: blog.tags,
  };
}
