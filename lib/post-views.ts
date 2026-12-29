/**
 * Where a reader came from, in the few groups /admin/stats shows. The browser
 * works out the group and sends only that, never the address it was on.
 *
 * record_post_view() in supabase/add_post_views.sql holds the same list and
 * stores a group it does not know as `other`.
 */
export const VIEW_SOURCES = ["direct", "site", "search", "social", "ai", "github", "other"] as const;
export type ViewSource = (typeof VIEW_SOURCES)[number];

/** In this order: gemini.google.com is an AI chat before it is a Google address. */
const HOSTS: [ViewSource, RegExp][] = [
  ["ai", /^(.+\.)?(chatgpt\.com|openai\.com|claude\.ai|gemini\.google\.com|perplexity\.ai|copilot\.microsoft\.com)$/],
  ["search", /^(.+\.)?(google(\.com?)?(\.[a-z]{2})?|bing\.com|duckduckgo\.com|coccoc\.com|search\.yahoo\.com|yandex\.(com|ru)|ecosia\.org|search\.brave\.com)$/],
  ["social", /^(.+\.)?(facebook\.com|messenger\.com|instagram\.com|threads\.(net|com)|linkedin\.com|lnkd\.in|x\.com|twitter\.com|t\.co|reddit\.com|zalo\.me|youtube\.com)$/],
  ["github", /^(.+\.)?github\.com$/],
];

export function toViewSource(value: unknown): ViewSource {
  return VIEW_SOURCES.find((source) => source === value) ?? "other";
}

/** `referrer` is document.referrer: an address, or empty when there is none to tell. */
export function viewSourceOf(referrer: string, ownHost: string): ViewSource {
  if (!URL.canParse(referrer)) return "direct";
  const bare = (host: string) => host.replace(/^www\./, "");
  const host = bare(new URL(referrer).hostname);
  if (host === bare(ownHost)) return "site";
  return HOSTS.find(([, pattern]) => pattern.test(host))?.[0] ?? "other";
}
