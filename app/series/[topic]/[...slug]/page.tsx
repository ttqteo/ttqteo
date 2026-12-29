import { HtmlPostPage } from "@/components/html-post-page";
import { PostBody } from "@/components/post-body";
import { ReaderArticle } from "@/components/reader-article";
import {
  GUIDE_SERIES,
  chapterNumber,
  flattenChapters,
  getSeriesByTag,
  groupChapters,
  hasTag,
  prevNext,
} from "@/lib/guides";
import { rawHtmlPath } from "@/lib/html-post";
import { chapterMetaItems } from "@/lib/post-meta";
import { readMinutes } from "@/lib/read-time";
import { shareOpenGraph } from "@/lib/share-metadata";
import { postPath } from "@/lib/sitemap-entries";
import { parseTags } from "@/lib/tags";
import {
  getPublishedSupabasePosts,
  getPublishedSupabasePostBySlug,
} from "@/lib/posts";
import { injectHeadingIds, tocFromHtml } from "@/lib/toc";
import Link from "next/link";
import { notFound } from "next/navigation";

// Catch-all vi slug trong DB co the chua "/" (slug blog cu dang nam/thang/ngay/ten).
export const dynamicParams = true;
export const revalidate = 300;

type PageProps = { params: Promise<{ topic: string; slug: string[] }> };

export async function generateStaticParams() {
  const posts = await getPublishedSupabasePosts();
  const params: { topic: string; slug: string[] }[] = [];
  for (const series of GUIDE_SERIES) {
    for (const p of posts) {
      if (p.type === "guide" && hasTag(p, series.tag)) {
        params.push({ topic: series.tag, slug: p.slug.split("/") });
      }
    }
  }
  return params;
}

export async function generateMetadata(props: PageProps) {
  const { topic, slug } = await props.params;
  if (!getSeriesByTag(topic)) return {};
  const post = await getPublishedSupabasePostBySlug(slug.join("/"));
  if (!post || post.type !== "guide") return {};
  return {
    title: post.title,
    description: post.description ?? undefined,
    alternates: { canonical: postPath(post) },
    openGraph: shareOpenGraph(["series", topic, ...slug.map(decodeURIComponent)]),
  };
}

export default async function GuideChapterPage(props: PageProps) {
  const params = await props.params;
  const { topic } = params;
  const slug = params.slug.join("/");

  const series = getSeriesByTag(topic);
  if (!series) notFound();

  const post = await getPublishedSupabasePostBySlug(slug);
  if (
    !post ||
    post.type !== "guide" ||
    !hasTag({ tags: post.tags ?? undefined }, series.tag)
  ) {
    notFound();
  }

  const all = await getPublishedSupabasePosts();
  const groups = groupChapters(all, series);
  const flat = flattenChapters(groups);
  const { prev, next } = prevNext(flat, slug);

  // A whole page of its own: only its address goes into this one, so its script
  // never runs as the site. The links sit in a bar under the frame, because the
  // page fills the window and the site draws nothing inside it.
  if (post.format === "html") {
    const link = "truncate py-3 text-muted-foreground transition-colors hover:text-brand";
    return (
      <HtmlPostPage
        slug={post.slug}
        title={post.title}
        src={rawHtmlPath(post.slug)}
        footer={
          <nav
            aria-label="Chapters"
            className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-4 border-t border-border bg-background px-4 font-mono text-[13px] sm:gap-6 sm:px-6"
          >
            {prev ? (
              <Link href={`/series/${series.tag}/${prev.slug}`} className={link}>
                ← {prev.title}
              </Link>
            ) : (
              <span />
            )}
            <Link href={`/series/${series.tag}`} className={link}>
              {series.title}
            </Link>
            {next ? (
              <Link
                href={`/series/${series.tag}/${next.slug}`}
                className="flex min-w-0 justify-end py-3 text-muted-foreground transition-colors hover:text-brand"
              >
                <span className="truncate">{next.title}</span>
                <span className="shrink-0 whitespace-pre"> →</span>
              </Link>
            ) : (
              <span />
            )}
          </nav>
        }
      />
    );
  }

  const html = injectHeadingIds(post.content);
  const tocs = tocFromHtml(html);
  const tags = parseTags(post.tags);

  return (
    <ReaderArticle
      slug={slug}
      title={post.title}
      backHref={`/series/${series.tag}`}
      backLabel={series.title.toLowerCase()}
      description={post.description || null}
      metaItems={chapterMetaItems({
        number: chapterNumber(groups, slug),
        seriesTitle: series.title,
        updatedAt: post.updatedAt,
        minutes: readMinutes(post.content),
      })}
      tags={tags}
      tocs={tocs}
      footer={
        <nav className="mt-14 flex justify-between gap-6 border-t border-border pt-6 font-mono text-[13px]">
          {prev ? (
            <Link
              href={`/series/${series.tag}/${prev.slug}`}
              className="min-w-0 text-muted-foreground transition-colors hover:text-brand"
            >
              ← {prev.title}
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link
              href={`/series/${series.tag}/${next.slug}`}
              className="min-w-0 text-right text-muted-foreground transition-colors hover:text-brand"
            >
              {next.title} →
            </Link>
          )}
        </nav>
      }
    >
      <PostBody html={html} />
    </ReaderArticle>
  );
}
