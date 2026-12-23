import { PageFrame, PageTitle } from "@/components/page-frame";
import { WrittenRow } from "@/components/portfolio/WrittenRow";
import { GUIDE_SERIES } from "@/lib/guides";
import { countPosts } from "@/lib/index-entries";
import { getPublishedPosts } from "@/lib/posts";
import { countTags } from "@/lib/tags";

export const revalidate = 300;

export const metadata = {
  title: "tags",
  description: "Duyệt bài viết theo chủ đề.",
  alternates: { canonical: "/tags" },
};

export default async function TagsIndexPage() {
  const posts = await getPublishedPosts();
  const counts = countTags(posts);
  const seriesTags = new Set(GUIDE_SERIES.map((s) => s.tag));

  return (
    <PageFrame>
      <PageTitle
        title="Tags"
        count={counts.length > 0 ? `${counts.length} ${counts.length === 1 ? "tag" : "tags"}` : undefined}
        subtitle="Duyệt bài viết theo chủ đề."
      />

      {counts.length === 0 ? (
        <p className="font-mono text-[13px] text-muted-foreground">No tagged posts yet.</p>
      ) : (
        <ul>
          {counts.map(({ tag, count }) => (
            <WrittenRow
              key={tag}
              href={`/tags/${encodeURIComponent(tag)}`}
              meta={countPosts(count)}
              title={tag}
              description={seriesTags.has(tag) ? "series" : undefined}
            />
          ))}
        </ul>
      )}
    </PageFrame>
  );
}
