import { displayDate } from "@/lib/display-date";
import type { UnifiedPost } from "@/lib/posts";
import { hrefForPost, parseTags } from "@/lib/tags";

/**
 * One post as a list row: what `/blog` and `/tags/[tag]` show, already
 * formatted, so a client component can render it without the post's source.
 *
 * `year` is the year of the date the row shows (UTC, like the date), so a row
 * never sits under a heading for another year. `readMinutes` is only set for
 * the post a page features.
 */
export type PostRow = {
  date: string;
  year: number;
  createdAt: string;
  title: string;
  description?: string;
  href: string;
  tags: string[];
  readMinutes?: number;
};

/**
 * Shared post → row mapping for `/blog` and `/tags/[tag]`, so the two listings
 * can't drift apart on date format, year or link.
 */
export function toPostRow(post: UnifiedPost): PostRow {
  return {
    date: displayDate(post.createdAt),
    year: new Date(post.createdAt).getUTCFullYear(),
    createdAt: post.createdAt,
    title: post.title,
    description: post.description,
    href: hrefForPost(post),
    tags: parseTags(post.tags),
  };
}

/** `5 posts`, and `1 post`: the mono count beside a page title or in a row's left column. */
export function countPosts(n: number): string {
  return `${n} ${n === 1 ? "post" : "posts"}`;
}

/**
 * The newest post opens the list while no tag filter is on. "Newest" is the
 * latest `createdAt`, wherever the row sits in the input; with a tag active, or
 * with no rows, nothing is featured. `rest` keeps the input order.
 */
export function pickFeatured(
  rows: PostRow[],
  activeTag: string | null,
): { featured: PostRow | null; rest: PostRow[] } {
  if (activeTag || rows.length === 0) return { featured: null, rest: rows };

  let featured = rows[0];
  for (const row of rows) {
    if (new Date(row.createdAt).getTime() > new Date(featured.createdAt).getTime()) {
      featured = row;
    }
  }
  return { featured, rest: rows.filter((row) => row !== featured) };
}
