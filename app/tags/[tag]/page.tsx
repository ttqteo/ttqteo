import { BackLink, PageFrame, PageTitle } from "@/components/page-frame";
import { PostYearList } from "@/components/post-year-list";
import { WrittenRow } from "@/components/portfolio/WrittenRow";
import { getSeriesByTag } from "@/lib/guides";
import { countPosts, toPostRow } from "@/lib/index-entries";
import { getPublishedPosts } from "@/lib/posts";
import { countTags, postsWithTag } from "@/lib/tags";
import { notFound } from "next/navigation";

export const dynamicParams = true;
export const revalidate = 300;

type PageProps = { params: Promise<{ tag: string }> };

export async function generateStaticParams() {
  const counts = countTags(await getPublishedPosts());
  return counts.map(({ tag }) => ({ tag }));
}

export async function generateMetadata(props: PageProps) {
  const { tag } = await props.params;
  const decoded = decodeURIComponent(tag).toLowerCase();
  return {
    title: `#${decoded}`,
    description: `Posts tagged ${decoded}.`,
    alternates: { canonical: `/tags/${encodeURIComponent(decoded)}` },
  };
}

export default async function TagPage(props: PageProps) {
  const { tag } = await props.params;
  const decoded = decodeURIComponent(tag).toLowerCase();

  const posts = postsWithTag(await getPublishedPosts(), decoded);
  if (posts.length === 0) notFound();

  const series = getSeriesByTag(decoded);
  const rows = posts.map(toPostRow);

  return (
    <PageFrame>
      <div className="-mt-2 mb-2">
        <BackLink href="/tags">all tags</BackLink>
      </div>

      <PageTitle
        title={<span className="[overflow-wrap:anywhere]">#{decoded}</span>}
        count={countPosts(posts.length)}
      />

      {series && (
        <ul className="mb-14">
          <WrittenRow
            href={`/series/${series.tag}`}
            meta="series"
            title={series.title}
            description={series.description}
          />
        </ul>
      )}

      <PostYearList rows={rows} />
    </PageFrame>
  );
}
