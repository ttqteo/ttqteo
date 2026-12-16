import { displayDate } from "@/lib/display-date";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The rules of the mono meta row under a post's title, as pure functions the
 * blog page and the chapter page both call. Dates come in raw (an ISO
 * timestamp or a bare MDX date) and leave as `20 Oct 2026`.
 */

/**
 * A database post counts as updated when its last edit is a day or more after
 * it was created: a fix minutes after publishing is not news. Returns the raw
 * `updatedAt` to show, or `null` for no item.
 */
export function databasePostUpdatedAt(createdAt: string, updatedAt: string): string | null {
  const gap = new Date(updatedAt).getTime() - new Date(createdAt).getTime();
  return gap >= DAY_MS ? updatedAt : null;
}

/**
 * An MDX post counts as updated only when its frontmatter says so (`updated`):
 * a reformat in git is not a revision. Returns the declared date, or `null`.
 */
export function mdxPostUpdatedAt(declared?: string | null): string | null {
  const value = declared?.trim();
  return value ? value : null;
}

/** `<n> min read`, the last item of every row. */
function readTime(minutes: number): string {
  return `${minutes} min read`;
}

/** Blog post: the date, `updated <date>` when it applies, then the read time. */
export function blogMetaItems({
  date,
  updatedAt,
  minutes,
}: {
  date: string;
  updatedAt: string | null;
  minutes: number;
}): string[] {
  return [
    displayDate(date),
    ...(updatedAt ? [`updated ${displayDate(updatedAt)}`] : []),
    readTime(minutes),
  ];
}

/**
 * Series chapter: `chapter 1.4 · <series name in lowercase>`, the updated date
 * (a chapter always shows it), then the read time. A chapter outside every
 * section has no number, and the first item is then the series name alone.
 */
export function chapterMetaItems({
  number,
  seriesTitle,
  updatedAt,
  minutes,
}: {
  number: string | null;
  seriesTitle: string;
  updatedAt: string;
  minutes: number;
}): string[] {
  const series = seriesTitle.toLowerCase();
  return [
    number ? `chapter ${number} · ${series}` : series,
    `updated ${displayDate(updatedAt)}`,
    readTime(minutes),
  ];
}
