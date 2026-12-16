import { PageFrame, PageTitle } from "@/components/page-frame";
import { WrittenRow } from "@/components/portfolio/WrittenRow";
import { GUIDE_SERIES, flattenChapters, groupChapters } from "@/lib/guides";
import { getPublishedSupabasePosts } from "@/lib/posts";

export const revalidate = 300;
export const metadata = {
  title: "series",
  description: "Long-form series: nhiều chương, đọc theo thứ tự.",
};

export default async function SeriesIndexPage() {
  const posts = await getPublishedSupabasePosts();

  const series = GUIDE_SERIES.map((s) => ({
    ...s,
    chapterCount: flattenChapters(groupChapters(posts, s)).length,
  }));

  return (
    <PageFrame>
      <PageTitle
        title="Series"
        count={`${series.length} series`}
        subtitle="Viết dài, nhiều chương, đọc theo thứ tự."
      />

      <ul>
        {series.map((s) => (
          <WrittenRow
            key={s.tag}
            href={`/series/${s.tag}`}
            meta={
              s.chapterCount > 0
                ? `${s.chapterCount} ${s.chapterCount === 1 ? "chapter" : "chapters"}`
                : "coming soon"
            }
            title={s.title}
            description={s.description}
          />
        ))}
      </ul>
    </PageFrame>
  );
}
