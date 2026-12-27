/**
 * What the preview and its shell at /raw-preview agree on. Here and not in the
 * route: a route file may only export what Next.js knows.
 */
export const RAW_PREVIEW_PATH = "/raw-preview";

/** From the shell to the page that frames it: send the code. */
export const RAW_PREVIEW_READY = "raw-preview:ready";

/** The `type` of the answer, `{ type, html }`. */
export const RAW_PREVIEW_HTML = "raw-preview:html";
