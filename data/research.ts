import type { Publication, ServiceEntry } from "@/components/portfolio/PublicationList";

/** Bolded wherever it appears in an author list. */
export const SELF = "Tran Tu Quang";

/** Shown next to the page header so the section reads as maintained. */
export const RESEARCH_UPDATED = "2026-12-16";

/**
 * What the research is about, for a reader outside the field. It names the
 * topic only: while a paper is under double-blind review, its title, tool
 * name, numbers and repo link stay off this site.
 */
export const brief = {
  years: "2025–2027",
  question: "Can we prove a vulnerability is real?",
  body: "A security advisory says a package is vulnerable, but it often has no working proof. I study how to build that proof automatically, and how to test such tools fairly.",
};

/** Papers under review right now. Set to 0 and the line leaves every page. */
const PAPERS_UNDER_REVIEW: number = 1;

export const reviewLine: string | null =
  PAPERS_UNDER_REVIEW === 0
    ? null
    : `${PAPERS_UNDER_REVIEW} paper${PAPERS_UNDER_REVIEW === 1 ? "" : "s"} under review`;

/** Accepted work, added once a venue notifies acceptance. */
export const publications: Publication[] = [];

/** Program committees, artifact evaluation, external reviewing. */
export const service: ServiceEntry[] = [];
