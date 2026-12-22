export type Lang = "en" | "vi";

/** One piece of copy in both languages of a paper page. */
export type Text = Record<Lang, string>;

export type PipelineStepId =
  | "input"
  | "plan"
  | "implement"
  | "execute"
  | "oracle"
  | "confirmed"
  | "reflect";

/** What a chapter is made of. A new chapter needs only data in these shapes. */
export type Block =
  | { kind: "text"; text: Text }
  | { kind: "list"; items: Text[] }
  | { kind: "table"; head: Text[]; rows: Text[][] }
  | { kind: "pipeline"; steps: Record<PipelineStepId, { label: Text; text: Text }> }
  | { kind: "citation"; bibtex: string };

export interface Chapter {
  /** The anchor in the address, so keep it stable. */
  id: string;
  title: Text;
  /** The one line under the title. */
  summary: Text;
  blocks: Block[];
}

/**
 * The detail page of a paper. Its title, authors and venue come from the entry
 * in data/research.ts and are not repeated here.
 */
export interface PaperDetail {
  status: Text;
  /** Page metadata, English only. */
  description: string;
  summary: Text;
  /** A short line under the summary, such as what is still to come. */
  notice?: Text;
  cards: { label: Text; value: Text }[];
  chapters: Chapter[];
}
