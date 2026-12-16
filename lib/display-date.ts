const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const BARE_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const BARE_LEGACY = /^(\d{2})-(\d{2})-(\d{4})$/;
const HAS_TIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;
const HAS_ZONE = /(Z|[+-]\d{2}(:?\d{2})?)$/i;

export type BareDateParts = { year: number; month: number; day: number };

/**
 * The calendar day of a bare `2025-05-31`, or of the legacy `31-05-2025` of the
 * MDX posts, read from its digits. `null` for anything else: a value with a
 * time, text that is not a date, or a month or day out of range.
 *
 * A bare date names a day, not an instant. Callers that need a timestamp build
 * it from these digits (in UTC) instead of handing the text to `Date`, whose
 * local-midnight reading lands on another day east or west of UTC.
 */
export function bareDateParts(value: string): BareDateParts | null {
  const text = value.trim();

  const iso = BARE_ISO.exec(text);
  const legacy = iso ? null : BARE_LEGACY.exec(text);
  let parts: BareDateParts;
  if (iso) {
    parts = { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) };
  } else if (legacy) {
    parts = { year: Number(legacy[3]), month: Number(legacy[2]), day: Number(legacy[1]) };
  } else {
    return null;
  }

  if (parts.month < 1 || parts.month > 12 || parts.day < 1 || parts.day > 31) return null;
  return parts;
}

/**
 * "20 Oct 2026". Written out rather than left to `toLocaleDateString`, whose
 * result depends on the runtime's locale data: the public pages are
 * prerendered, so the build machine would otherwise decide how dates read.
 *
 * An ISO timestamp reads in UTC (a time with no zone is taken as UTC too). A
 * bare date (see `bareDateParts`) is read from its digits without `Date`, so no
 * time zone can move it to another day. Anything it cannot read is returned as
 * it came.
 */
export function displayDate(value: string): string {
  const text = value.trim();

  const bare = bareDateParts(text);
  if (bare) return `${bare.day} ${MONTHS[bare.month - 1]} ${bare.year}`;
  // Shaped like a bare date but out of range: not a date, and not for `Date` to
  // guess at either (it would read `01-13-2025` as 13 January).
  if (BARE_ISO.test(text) || BARE_LEGACY.test(text)) return value;

  const stamp = HAS_TIME.test(text) && !HAS_ZONE.test(text) ? `${text}Z` : text;
  const date = new Date(stamp);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}
