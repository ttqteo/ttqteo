import { revalidatePath } from "next/cache";

/**
 * Marks every cached page stale after a write that readers can see. A post
 * shows on its own page, on /blog, on the home page and in tags and series, and
 * the site is small, so one call over the root layout cannot miss a page.
 *
 * Route handlers and Server Actions only. Draft saves do not call it.
 */
export function refreshPublicPages(): void {
  revalidatePath("/", "layout");
}
