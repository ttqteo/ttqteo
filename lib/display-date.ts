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

function fromDigits(day: number, month: number, year: number, raw: string): string {
  if (month < 1 || month > 12 || day < 1 || day > 31) return raw;
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

/**
 * "20 Oct 2026". Written out rather than left to `toLocaleDateString`, whose
 * result depends on the runtime's locale data: the public pages are
 * prerendered, so the build machine would otherwise decide how dates read.
 *
 * An ISO timestamp reads in UTC (a time with no zone is taken as UTC too). A
 * bare `2025-05-31`, or the legacy `31-05-2025` of the MDX posts, is read from
 * its digits without `Date`, so no time zone can move it to another day.
 * Anything it cannot read is returned as it came.
 */
export function displayDate(value: string): string {
  const text = value.trim();

  const iso = BARE_ISO.exec(text);
  if (iso) return fromDigits(Number(iso[3]), Number(iso[2]), Number(iso[1]), value);

  const legacy = BARE_LEGACY.exec(text);
  if (legacy) return fromDigits(Number(legacy[1]), Number(legacy[2]), Number(legacy[3]), value);

  const stamp = HAS_TIME.test(text) && !HAS_ZONE.test(text) ? `${text}Z` : text;
  const date = new Date(stamp);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}
