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

/** What one run of an input does; "any" when the verdict does not depend on it. */
export type Outcome = "triggers" | "silent" | "any";

/** How strongly a part of a bar stands out; "out" is what the study leaves out. */
export type Tone = "strong" | "soft" | "plain" | "out";

/** What a chapter is made of. A new chapter needs only data in these shapes. */
export type Block =
  | { kind: "text"; text: Text }
  | { kind: "list"; items: Text[] }
  | { kind: "table"; head: Text[]; rows: Text[][] }
  | { kind: "pipeline"; steps: Record<PipelineStepId, { label: Text; text: Text }> }
  | { kind: "sources"; parts: Text[]; total: Text; caption: Text }
  | {
      kind: "swap";
      llm: Text;
      code: Text;
      roles: { name: Text; job: Text; llm: Text; code: Text }[];
      caption: Text;
    }
  | {
      kind: "verdicts";
      head: Text[];
      rows: { vulnerable: Outcome; patched: Outcome; proof?: boolean; verdict: Text; why: Text }[];
      caption: Text;
    }
  | {
      kind: "defects";
      pollution: { input: Text; target: Text; effect: Text };
      traversal: { input: Text; folder: Text; effect: Text };
      caption: Text;
    }
  | {
      kind: "shares";
      /** Each bar is one whole; its parts add up to the number in its title. */
      bars: { title: Text; parts: { label: Text; note?: Text; value: number; tone: Tone }[] }[];
      caption: Text;
    }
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
  /** Page metadata, English only. */
  description: string;
  /** The paper in two or three plain sentences, for a reader outside the field. */
  intro: Text;
  /** Text from the paper's abstract, shown under its own label. */
  summary: Text;
  /** A short line under the summary, such as what is still to come. */
  notice?: Text;
  /** The conference in short; the venue's own name comes from data/research.ts. */
  conference: {
    label: Text;
    /** The full official name, English only. */
    name: string;
    about: Text;
    /** `href` is the source of a fact that readers may want to check. */
    facts: { label: Text; value: Text; href?: string }[];
    link: { label: Text; href: string };
  };
  cards: { label: Text; value: Text }[];
  chapters: Chapter[];
}
