/**
 * Chat apps often crop a share image to an almost square box around its middle.
 * Everything on the card stays inside this width, out of the image's 1200px.
 */
export const SHARE_SAFE_WIDTH = 720;

const MAX_TITLE = 110;
/** An average letter of the title font, as a share of the font size, rounded up. */
const LETTER_WIDTH = 0.48;

/** The title cut to a length that fits, at the end of a word, and its font size. */
export function fitShareTitle(title: string): { text: string; size: number } {
  let text = title.trim().replace(/\s+/g, " ");
  if (text.length > MAX_TITLE) {
    const cut = text.slice(0, MAX_TITLE);
    const space = cut.lastIndexOf(" ");
    text = `${(space > 0 ? cut.slice(0, space) : cut).replace(/[\s.,:;–—-]+$/, "")}…`;
  }

  const byLength = text.length <= 12 ? 168 : text.length <= 28 ? 96 : text.length <= 60 ? 74 : text.length <= 90 ? 62 : 58;
  // The longest word has to fit on a line of its own.
  const longest = Math.max(...text.split(" ").map((word) => word.length));
  return { text, size: Math.min(byLength, Math.floor(SHARE_SAFE_WIDTH / (longest * LETTER_WIDTH))) };
}
