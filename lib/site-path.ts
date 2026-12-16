const FALLBACK_PATH = "/admin";

/**
 * Where `next` leads, if it is a path on this site; /admin if it is anything
 * else. `next` comes from a query string, so it is an attacker's to choose.
 *
 * The URL parser decides what an address means, not string checks: it drops
 * tabs and newlines and reads a backslash as a slash, so `/<tab>/evil.example`
 * and `/\evil.example` are really `//evil.example`, which a check on the first
 * two characters misses. Resolving it against the site's origin and comparing
 * origins catches those. The leading slash is checked as well, because
 * `@evil.example` resolves to a harmless path here but would build a different
 * host if anyone joined it to the origin as a string. So callers redirect to
 * the URL this returns and never to a joined string.
 */
export function siteUrl(next: string | null | undefined, origin: string): URL {
  const fallback = new URL(FALLBACK_PATH, origin);
  if (typeof next !== "string" || !next.startsWith("/")) return fallback;
  let resolved: URL;
  try {
    resolved = new URL(next, origin);
  } catch {
    return fallback;
  }
  return resolved.origin === fallback.origin ? resolved : fallback;
}

/**
 * The address the Google login comes back to. With no `next` it is the plain
 * callback, which is what the /admin login button has always sent.
 */
export function authCallbackUrl(origin: string, next?: string): string {
  const callback = `${origin}/auth/callback`;
  return next ? `${callback}?next=${encodeURIComponent(next)}` : callback;
}

/**
 * The address itself when it is a complete http or https one, else null. A
 * redirect that came back from the OAuth server is followed only through this:
 * `javascript:`, `data:` and the like must never be assigned to the location.
 */
export function httpUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}
