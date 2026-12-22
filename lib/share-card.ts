import { publications } from "@/data/research";
import { displayDate } from "@/lib/display-date";
import { getSeriesByTag, hasTag } from "@/lib/guides";
import { getBlogForSlug } from "@/lib/markdown";
import { getPublishedSupabasePostBySlug } from "@/lib/posts";

export type ShareCard = {
  title: string;
  /** What the page is, over the title: a venue, "Blog · 31 May 2025", a series. */
  label?: string;
  /** Under the title, on the home card only. */
  sentence?: string;
};

const HOME: ShareCard = {
  title: "ttqteo",
  sentence: "I build software, write open source, and research security.",
};

/**
 * What the share image of a page says, by the segments of the page's path. The
 * text is looked up, never taken from the address: otherwise anyone could make
 * an image on this domain that says what they like. `null` when the path has no
 * card of its own.
 */
export async function shareCardFor(path: string[]): Promise<ShareCard | null> {
  const [section, ...rest] = path;
  if (!section) return HOME;

  if (section === "research" && rest.length === 1) {
    const paper = publications.find((p) => p.id === rest[0]);
    return paper?.title ? { label: paper.venue, title: paper.title } : null;
  }

  if (section === "blog" && rest.length > 0) {
    const slug = rest.join("/");
    const mdx = await getBlogForSlug(slug);
    if (mdx) return blogCard(mdx.frontmatter.title, mdx.frontmatter.date);
    const post = await getPublishedSupabasePostBySlug(slug);
    return post?.type === "article" ? blogCard(post.title, post.createdAt) : null;
  }

  if (section === "series" && rest.length > 0) {
    const [topic, ...slug] = rest;
    const series = getSeriesByTag(topic);
    if (!series) return null;
    if (slug.length === 0) return { label: "Series", title: series.title };
    const post = await getPublishedSupabasePostBySlug(slug.join("/"));
    if (post?.type !== "guide" || !hasTag({ tags: post.tags ?? undefined }, series.tag)) return null;
    return { label: series.title, title: post.title };
  }

  return null;
}

const blogCard = (title: string, date: string): ShareCard => ({
  label: `Blog · ${displayDate(date)}`,
  title,
});
