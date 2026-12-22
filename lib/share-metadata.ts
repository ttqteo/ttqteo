export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 };

/**
 * The `openGraph` metadata of a page with its own image. Next replaces the
 * layout's whole `openGraph` object with a page's, so this repeats all of it;
 * the title and description are filled in from the page's own.
 */
export function shareOpenGraph(path: string[]) {
  return {
    siteName: "ttqteo",
    type: "website" as const,
    images: [{ url: ["/og", ...path.map(encodeURIComponent)].join("/"), ...SHARE_IMAGE_SIZE }],
  };
}
