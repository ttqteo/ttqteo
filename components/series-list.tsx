import { WrittenRow } from "@/components/portfolio/WrittenRow";
import { GUIDE_SERIES, flattenChapters, groupChapters } from "@/lib/guides";
import type { UnifiedPost } from "@/lib/posts";

/** The series at the end of /blog, one row each. /series redirects to its anchor. */
export function SeriesList({ posts }: { posts: UnifiedPost[] }) {
  return (
    <section id="series" aria-labelledby="series-title" className="mt-20 scroll-mt-20">
      <h2 id="series-title" className="font-serif text-lane font-light">
        Series
      </h2>
      <p className="mb-6 mt-2 font-serif text-lg text-ink-soft">
        Viết dài, nhiều chương, đọc theo thứ tự.
      </p>
      <ul>
        {GUIDE_SERIES.map((series) => {
          const chapters = flattenChapters(groupChapters(posts, series)).length;
          return (
            <WrittenRow
              key={series.tag}
              href={`/series/${series.tag}`}
              meta={
                chapters > 0 ? `${chapters} ${chapters === 1 ? "chapter" : "chapters"}` : "coming soon"
              }
              title={series.title}
              description={series.description}
            />
          );
        })}
      </ul>
    </section>
  );
}
