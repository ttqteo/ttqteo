import { PageFrame, PageTitle } from "@/components/page-frame";
import { SeriesList } from "@/components/series-list";
import { countPosts, pickFeatured, toPostRow } from "@/lib/index-entries";
import { getBlogReadMinutes } from "@/lib/markdown";
import { getPublishedPosts, getPublishedSupabasePostBySlug, type UnifiedPost } from "@/lib/posts";
import { readMinutes } from "@/lib/read-time";
import { Metadata } from "next";
import { BlogIndex } from "./components/blog-index";

export const metadata: Metadata = {
  title: "blog",
  description:
    "Blog của Tran Tu Quang (ttqteo): ghi chép về lập trình, AI và chuyện đi học lại.",
  alternates: { canonical: "/blog" },
};

export const revalidate = 300;

/**
 * Minutes to read one post: the MDX file when the post comes from one, else
 * the HTML in the database. Only the featured post needs it, so the list does
 * not read a body per row. An HTML post has none: its page often writes its
 * text by script, so a count would be wrong.
 */
async function minutesToRead(post: UnifiedPost): Promise<number | undefined> {
  if (post.source === "mdx") {
    return (await getBlogReadMinutes(post.slug)) ?? undefined;
  }
  const full = await getPublishedSupabasePostBySlug(post.slug);
  return full && full.format !== "html" ? readMinutes(full.content) : undefined;
}

export default async function BlogIndexPage() {
  const published = await getPublishedPosts();
  const posts = published.filter((p) => p.type === "article");
  const rows = posts.map(toPostRow);

  // The client list features the same post, by the same rule; this only adds
  // its read time. The row and the post sit at the same index.
  const { featured } = pickFeatured(rows, null);
  if (featured) {
    featured.readMinutes = await minutesToRead(posts[rows.indexOf(featured)]);
  }

  return (
    <PageFrame>
      <PageTitle
        title="Blog"
        count={countPosts(rows.length)}
        subtitle="Ghi chép về lập trình, AI và chuyện đi học lại."
      />
      <BlogIndex rows={rows} />
      <SeriesList posts={published} />
    </PageFrame>
  );
}
