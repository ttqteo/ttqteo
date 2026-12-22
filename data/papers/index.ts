import { aamas2027Findings } from "./aamas2027-findings";
import type { PaperDetail } from "./types";

/** Detail pages by the `id` of the entry in data/research.ts, which is also the slug. */
const PAPER_DETAILS = new Map<string, PaperDetail>([
  ["aamas2027-findings", aamas2027Findings],
]);

export const paperSlugs = [...PAPER_DETAILS.keys()];

export const getPaperDetail = (id: string) => PAPER_DETAILS.get(id);

/** The address of a paper's detail page, or null when it has none. */
export const paperHref = (id: string) => (PAPER_DETAILS.has(id) ? `/research/${id}` : null);
