import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PaperPage } from "@/components/paper/paper-page";
import { ViewTracker } from "@/components/view-tracker";
import { getPaperDetail, paperSlugs, paperViewSlug } from "@/data/papers";
import { publications } from "@/data/research";
import { shareOpenGraph } from "@/lib/share-metadata";

type PageProps = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return paperSlugs.map((slug) => ({ slug }));
}

async function loadPaper(params: PageProps["params"]) {
  const { slug } = await params;
  const publication = publications.find((p) => p.id === slug);
  const detail = getPaperDetail(slug);
  if (!publication || !detail) notFound();
  return { publication, detail };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { publication, detail } = await loadPaper(params);
  return {
    title: publication.title,
    description: detail.description,
    alternates: { canonical: `/research/${publication.id}` },
    openGraph: shareOpenGraph(["research", publication.id]),
  };
}

export default async function ResearchPaperPage({ params }: PageProps) {
  const paper = await loadPaper(params);
  return (
    <>
      <PaperPage {...paper} />
      <ViewTracker slug={paperViewSlug(paper.publication.id)} />
    </>
  );
}
