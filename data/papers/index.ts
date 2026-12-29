import { aamas2027Findings } from "./aamas2027-findings";
import type { PaperDetail } from "./types";

/**
 * Detail pages by the `id` of the entry in data/research.ts, which is also the
 * slug. A new one needs a line in supabase/add_post_views.sql, run on the
 * database too, or its views are not counted.
 */
const PAPER_DETAILS = new Map<string, PaperDetail>([
  ["aamas2027-findings", aamas2027Findings],
]);

export const paperSlugs = [...PAPER_DETAILS.keys()];

export const getPaperDetail = (id: string) => PAPER_DETAILS.get(id);

/** What the views of a paper are counted under. It is also its address, without the first slash. */
export const paperViewSlug = (id: string) => `research/${id}`;

/** The address of a paper's detail page, or null when it has none. */
export const paperHref = (id: string) => (PAPER_DETAILS.has(id) ? `/research/${id}` : null);
