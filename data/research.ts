import type { Publication, ServiceEntry } from "@/components/portfolio/PublicationList";

/** Bolded wherever it appears in an author list. */
export const SELF = "Tran Tu Quang";

/** Shown next to the page header so the section reads as maintained. */
export const RESEARCH_UPDATED = "2026-12-22";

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
const PAPERS_UNDER_REVIEW: number = 0;

export const reviewLine: string | null =
  PAPERS_UNDER_REVIEW === 0
    ? null
    : `${PAPERS_UNDER_REVIEW} paper${PAPERS_UNDER_REVIEW === 1 ? "" : "s"} under review`;

/** Accepted work, added once a venue notifies acceptance. */
export const publications: Publication[] = [
  {
    id: "aamas2027-findings",
    title:
      "Measuring What the LLM Adds in an Agentic Pipeline for Proof-of-Vulnerability Generation",
    authors: [SELF, "Phan The Duy"],
    // Findings is its own volume, apart from the Proceedings: keep the full name.
    venue: "Findings of AAMAS 2027",
    year: 2027,
    // The first two sentences of the paper's abstract.
    note: "Agentic pipelines use large language models (LLMs) to reproduce disclosed software vulnerabilities by generating a proof of vulnerability (PoV), an input that makes the defect observable. These systems are typically evaluated by an overall success rate, which does not separate how much success comes from the LLM and how much from the defect classes themselves.",
    links: [{ label: "code", href: "https://github.com/ttqteo/deltapov" }],
  },
];

/** Program committees, artifact evaluation, external reviewing. */
export const service: ServiceEntry[] = [];
