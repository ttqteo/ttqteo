/**
 * Whether to draw the admin toolbar before the server has said who this is.
 * The head script (app/layout.tsx) guesses at first paint and AdminProvider
 * settles it once /api/admin/me answers. A wrong guess is a toolbar that
 * flashes on every reload, so the guess needs both a session cookie and an
 * earlier yes from the API in this browser.
 */

export const ADMIN_CHROME_KEY = "ttqteo:is-admin:v1";

/**
 * Supabase keeps its session in `sb-<project-ref>-auth-token`, split into
 * `.0`, `.1` when long. The `=` matters: an unfinished login leaves
 * `sb-<ref>-auth-token-code-verifier` behind, which is not a session.
 */
const AUTH_COOKIE = /(^|;\s*)sb-[^=]*-auth-token(\.\d+)?=/;

export function hasAuthCookie(): boolean {
  return AUTH_COOKIE.test(document.cookie);
}

/** Keeps the API's answer for the next page load. */
export function rememberAdmin(admin: boolean): void {
  try {
    if (admin) window.localStorage.setItem(ADMIN_CHROME_KEY, "1");
    else window.localStorage.removeItem(ADMIN_CHROME_KEY);
  } catch {
    /* blocked or full: the toolbar just waits for the API */
  }
}

/** Runs in <head>, in a try of its own, so blocked storage cannot break the page. */
export const ADMIN_CHROME_HEAD_SNIPPET =
  `try{if(${AUTH_COOKIE}.test(document.cookie)` +
  `&&localStorage.getItem(${JSON.stringify(ADMIN_CHROME_KEY)})==="1")` +
  `document.documentElement.classList.add("is-admin");}catch(e){}`;
