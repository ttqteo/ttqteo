import { PageFrame, PageTitle } from "@/components/page-frame";
import { WrittenRow } from "@/components/portfolio/WrittenRow";
import {
  GUIDE_SERIES,
  chapterNumber,
  flattenChapters,
  getSeriesByTag,
  groupChapters,
  hasTag,
} from "@/lib/guides";
import { displayDate } from "@/lib/display-date";
import { getPublishedSupabasePosts } from "@/lib/posts";
import { shareOpenGraph } from "@/lib/share-metadata";
import { notFound } from "next/navigation";

// Chi cac series khai bao trong config moi co trang hub; moi path khac 404
// ngay tu build nen dynamic segment nay khong nuot cac URL go nham.
export const revalidate = 300;
export const dynamicParams = false;

export function generateStaticParams() {
  return GUIDE_SERIES.map((s) => ({ topic: s.tag }));
}

type PageProps = { params: Promise<{ topic: string }> };

export async function generateMetadata(props: PageProps) {
  const { topic } = await props.params;
  const series = getSeriesByTag(topic);
  if (!series) return {};
  return {
    title: series.title,
    description: series.description,
    alternates: { canonical: `/series/${series.tag}` },
    openGraph: shareOpenGraph(["series", topic]),
  };
}

const sectionHeading = "mb-2 font-serif text-lane font-light";

export default async function GuideHubPage(props: PageProps) {
  const { topic } = await props.params;
  const series = getSeriesByTag(topic);
  if (!series) notFound();

  const posts = await getPublishedSupabasePosts();
  const groups = groupChapters(posts, series);
  const chapterCount = flattenChapters(groups).length;
  const fieldNotes = posts
    .filter((p) => p.type === "article" && hasTag(p, series.tag))
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

  return (
    <PageFrame>
      <PageTitle
        title={series.title}
        count={`${chapterCount} ${chapterCount === 1 ? "chapter" : "chapters"}`}
        subtitle={series.description}
      />

      {groups.length === 0 && (
        <p className="font-serif text-xl text-ink-soft">No chapters yet.</p>
      )}

      {groups.map(({ section, chapters }) => (
        <section key={section.key} className="mb-14">
          <h2 className={sectionHeading}>{section.title}</h2>
          <ol>
            {chapters.map((c) => (
              <WrittenRow
                key={c.id}
                href={`/series/${series.tag}/${c.slug}`}
                meta={chapterNumber(groups, c.slug)}
                title={c.title}
                description={c.description}
              />
            ))}
          </ol>
        </section>
      ))}

      {fieldNotes.length > 0 && (
        <section className="mt-16">
          <h2 className={sectionHeading}>Field notes</h2>
          <p className="mb-4 font-serif text-lg text-ink-soft">
            Related posts from the blog.
          </p>
          <ul>
            {fieldNotes.map((p) => (
              <WrittenRow
                key={p.id}
                href={`/blog/${p.slug}`}
                meta={displayDate(p.createdAt)}
                title={p.title}
              />
            ))}
          </ul>
        </section>
      )}
    </PageFrame>
  );
}
