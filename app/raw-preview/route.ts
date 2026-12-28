import { HTML_PAGE_HEADERS } from "@/lib/html-post";
import { RAW_PREVIEW_HTML, RAW_PREVIEW_READY } from "@/lib/raw-preview";

/**
 * The empty shell of the writing page's preview. It takes the code by one
 * message from the page that frames it and writes it as its own document, so
 * unsaved code never reaches a server, and in-page links and site addresses
 * work as on the public page. The headers sandbox it, as they do a post.
 */
export const dynamic = "force-static";

// A sandboxed frame has no origin to name, so the ready message goes to "*".
// It carries nothing. What is checked is the sender of the answer.
const SHELL = `<!doctype html><html><head><meta charset="utf-8"><script>
addEventListener("message", function take(event) {
  var data = event.data;
  if (event.source !== parent || !data || data.type !== ${JSON.stringify(RAW_PREVIEW_HTML)}) return;
  removeEventListener("message", take);
  document.open();
  document.write(data.html);
  document.close();
});
parent.postMessage(${JSON.stringify(RAW_PREVIEW_READY)}, "*");
</script></head><body></body></html>`;

export function GET() {
  return new Response(SHELL, { headers: HTML_PAGE_HEADERS });
}
