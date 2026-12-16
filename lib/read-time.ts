import matter from "gray-matter";

export const WORDS_PER_MINUTE = 200;

/**
 * Minutes to read `text`, at 200 words a minute, rounded up and never under 1.
 *
 * A word is a run of letters or digits in any script, so a Vietnamese syllable
 * counts as one. HTML tags (with their attribute values), entities, and the
 * target of a markdown link or image (`](...)`) are dropped first: they are
 * markup the reader never sees. The text of a link still counts.
 */
export function readMinutes(text: string): number {
  const visible = text
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/?[A-Za-z][^>]*>/g, " ")
    .replace(/&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);/gi, " ")
    .replace(/\]\([^)]*\)/g, "] ");
  const words = visible.match(/[\p{L}\p{M}\p{N}]+/gu)?.length ?? 0;
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}

/** `readMinutes` of an MDX file's text, without its frontmatter. */
export function readMinutesOfMdx(raw: string): number {
  return readMinutes(matter(raw).content);
}
