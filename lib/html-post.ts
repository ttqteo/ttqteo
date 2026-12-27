/**
 * The rules of an HTML post, a post that is a whole page with its own CSS and
 * JavaScript. The frame, the preview, the routes, the API and the MCP tools all
 * import them from here, so the frame and the header cannot drift apart. No React
 * and nothing server-only: the browser uses this file too.
 */

export type PostFormat = "normal" | "html";

/** A row from before the column exists has no format, and is a normal post. */
export function toPostFormat(value: unknown): PostFormat {
  return value === "html" ? "html" : "normal";
}

/**
 * What the page may do. Its own origin is deliberately not on the list: without
 * it the page's script cannot read the login cookies or call the API as the
 * owner, who is on the same origin.
 */
export const HTML_POST_SANDBOX =
  "allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation";

/**
 * Sent with every answer of an address that serves a post's HTML. The sandbox is
 * in the header too, because the address can be opened without the frame.
 */
export const HTML_PAGE_HEADERS: Readonly<Record<string, string>> = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy": `sandbox ${HTML_POST_SANDBOX}; frame-ancestors 'self'`,
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex",
};

/** A Vercel function takes a body of at most 4.5 MB, and JSON escaping can double a page. */
export const HTML_POST_MAX_BYTES = 2 * 1024 * 1024;

export function htmlPostBytes(html: string): number {
  return new TextEncoder().encode(html).length;
}

/** A size in MB, rounded up so a page just over the limit does not read as equal to it. */
export function htmlPostMegabytes(bytes: number): string {
  return (Math.ceil((bytes / (1024 * 1024)) * 100) / 100).toFixed(2);
}

/** What the owner reads about a page over the limit, from the API and the writing page. */
export function tooLargeMessage(bytes: number): string {
  return `Trang HTML nặng ${htmlPostMegabytes(bytes)} MB, quá giới hạn ${HTML_POST_MAX_BYTES / (1024 * 1024)} MB. Hãy tải ảnh lên bằng nút ảnh thay vì nhúng thẳng vào code.`;
}

export function rawHtmlPath(slug: string): string {
  return `/raw/${slug.split("/").map(encodeURIComponent).join("/")}`;
}
