import { HTML_PAGE_HEADERS } from "@/lib/html-post";
import { getPublishedHtmlContent } from "@/lib/posts";

/**
 * The HTML of a live HTML post, exactly as stored: what the frame on
 * /blog/<slug> or /series/<topic>/<slug> loads. Every answer carries the
 * sandbox header, the 404 too, so the address is safe to open without the
 * frame. Cached like the blog page, and refreshPublicPages() marks it stale
 * with the rest.
 */
export const dynamic = "force-static";
export const revalidate = 300;

/** None at build time: each page is made on its first visit, then cached. */
export function generateStaticParams() {
  return [];
}

function decodeSlug(parts: string[]): string | null {
  try {
    return parts.map(decodeURIComponent).join("/");
  } catch {
    return null;
  }
}

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string[] }> }) {
  const slug = decodeSlug((await params).slug);
  // A database failure throws, so Next keeps the last good copy.
  const html = slug === null ? null : await getPublishedHtmlContent(slug);
  if (html === null) {
    return new Response("Not found", { status: 404, headers: HTML_PAGE_HEADERS });
  }
  return new Response(html, { headers: HTML_PAGE_HEADERS });
}
