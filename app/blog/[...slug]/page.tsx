import { HtmlPostPage } from "@/components/html-post-page";
import { ReaderArticle, type ReaderToc } from "@/components/reader-article";
import { PostBody } from "@/components/post-body";
import {
  getAllBlogStaticPaths,
  getBlogForSlug,
  getBlogReadMinutes,
  getBlogTocs,
} from "@/lib/markdown";
import {
  getPublishedSupabasePosts,
  getPublishedSupabasePostBySlug,
} from "@/lib/posts";
import { rawHtmlPath } from "@/lib/html-post";
import {
  blogMetaItems,
  databasePostUpdatedAt,
  mdxPostUpdatedAt,
} from "@/lib/post-meta";
import { readMinutes } from "@/lib/read-time";
import { shareOpenGraph } from "@/lib/share-metadata";
import { postPath } from "@/lib/sitemap-entries";
import { injectHeadingIds, tocFromHtml } from "@/lib/toc";
import { GUIDE_SERIES, hasTag } from "@/lib/guides";
import { parseTags } from "@/lib/tags";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import { AdminEditButton } from "./admin-edit-button";

// MDX + published supabase paths are pre-rendered via generateStaticParams;
// anything newer renders on demand and is then cached for `revalidate` seconds.
export const dynamicParams = true;
export const revalidate = 300;

type PageProps = {
  params: Promise<{ slug: string[] }>;
};

export async function generateMetadata(props: PageProps) {
  const params = await props.params;
  const slug = params.slug.join("/");

  const mdxRes = await getBlogForSlug(slug);
  if (mdxRes) {
    const { frontmatter } = mdxRes;
    return {
      title: `${!frontmatter.isPublished ? "[draft] " : ""}${frontmatter.title}`,
      description: frontmatter.description,
      alternates: { canonical: postPath({ slug, type: "article" }) },
      openGraph: shareOpenGraph(["blog", ...params.slug.map(decodeURIComponent)]),
    };
  }

  const dbPost = await getPublishedSupabasePostBySlug(slug);
  if (dbPost) {
    return {
      title: `${!dbPost.isPublished ? "[draft] " : ""}${dbPost.title}`,
      description: dbPost.description ?? undefined,
      alternates: { canonical: postPath(dbPost) },
      openGraph: shareOpenGraph(["blog", ...params.slug.map(decodeURIComponent)]),
    };
  }

  return {};
}

export async function generateStaticParams() {
  const [mdxPaths, dbPosts] = await Promise.all([
    getAllBlogStaticPaths(),
    getPublishedSupabasePosts(),
  ]);

  const slugs = new Set(mdxPaths ?? []);
  for (const post of dbPosts) {
    if (post.type === "article") slugs.add(post.slug);
  }

  return [...slugs].map((it) => ({ slug: it.split("/") }));
}

export default async function BlogPage(props: PageProps) {
  const params = await props.params;
  const slug = params.slug.join("/");

  const mdxRes = await getBlogForSlug(slug);

  let title: string;
  let description: string | null = null;
  let date: string;
  let updatedAt: string | null = null;
  let minutes: number;
  let cover: string | null = null;
  let tags: string[] = [];
  let tocs: ReaderToc[] = [];
  let body: React.ReactNode;

  if (mdxRes) {
    title = mdxRes.frontmatter.title;
    description = mdxRes.frontmatter.description || null;
    date = mdxRes.frontmatter.date;
    cover = mdxRes.frontmatter.cover || null;
    tags = parseTags(mdxRes.frontmatter.tags);
    tocs = await getBlogTocs(slug);
    body = <PostBody>{mdxRes.content}</PostBody>;
    minutes = (await getBlogReadMinutes(slug)) ?? 1;

    // Declared in frontmatter, not inferred from git: see `BlogMdxFrontmatter`.
    updatedAt = mdxPostUpdatedAt(mdxRes.frontmatter.updated);
  } else {
    const dbPost = await getPublishedSupabasePostBySlug(slug);
    // Guide chapters have one canonical URL under their series hub.
    if (dbPost && dbPost.type === "guide") {
      const series = GUIDE_SERIES.find((s) =>
        hasTag({ tags: dbPost.tags ?? undefined }, s.tag),
      );
      if (series) redirect(`/series/${series.tag}/${slug}`);
      notFound();
    }
    if (!dbPost || !dbPost.isPublished) {
      notFound();
    }
    // A whole page of its own: only its address goes into this one.
    if (dbPost.format === "html") {
      return <HtmlPostPage slug={dbPost.slug} title={dbPost.title} src={rawHtmlPath(dbPost.slug)} />;
    }
    title = dbPost.title;
    description = dbPost.description || null;
    date = dbPost.createdAt;
    tags = parseTags(dbPost.tags);
    updatedAt = databasePostUpdatedAt(dbPost.createdAt, dbPost.updatedAt);
    minutes = readMinutes(dbPost.content);
    const html = injectHeadingIds(dbPost.content);
    tocs = tocFromHtml(html);
    body = <PostBody html={html} />;
  }

  return (
    <ReaderArticle
      slug={slug}
      title={title}
      backHref="/blog"
      backLabel="blog"
      headerAction={<AdminEditButton slug={slug} />}
      description={description}
      metaItems={blogMetaItems({ date, updatedAt, minutes })}
      tags={tags}
      tocs={tocs}
    >
      {cover && (
        <div className="w-full mb-7">
          <Image
            src={cover}
            alt="cover"
            width={700}
            height={400}
            className="w-full h-[400px] rounded-md border object-contain bg-white"
          />
        </div>
      )}
      {body}
    </ReaderArticle>
  );
}
