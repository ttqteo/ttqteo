// @vitest-environment node
import { describe, expect, it } from "vitest";
import * as route from "@/app/raw-preview/route";
import { HTML_PAGE_HEADERS } from "@/lib/html-post";
import { RAW_PREVIEW_HTML, RAW_PREVIEW_READY } from "@/lib/raw-preview";

const shell = async () => (await route.GET()).text();

/** Runs the shell's script in a stand-in for the frame's window. */
async function runShell() {
  const script = /<script>([\s\S]*)<\/script>/.exec(await shell())![1];
  const sent: unknown[] = [];
  const written: string[] = [];
  const listeners = new Set<(e: unknown) => void>();
  const parent = { postMessage: (data: unknown) => sent.push(data) };
  new Function("parent", "addEventListener", "removeEventListener", "document", script)(
    parent,
    (_: string, fn: (e: unknown) => void) => listeners.add(fn),
    (_: string, fn: (e: unknown) => void) => listeners.delete(fn),
    { open: () => {}, write: (html: string) => written.push(html), close: () => {} },
  );
  const send = (source: unknown, data: unknown) =>
    [...listeners].forEach((fn) => fn({ source, data }));
  return { parent, sent, written, send };
}

describe("/raw-preview", () => {
  it("is static", () => {
    expect(route.dynamic).toBe("force-static");
  });

  it("answers with the headers of an HTML post", async () => {
    const res = await route.GET();
    expect(res.status).toBe(200);
    for (const [name, value] of Object.entries(HTML_PAGE_HEADERS)) {
      expect(res.headers.get(name)).toBe(value);
    }
  });

  it("is the same empty shell every time, with nothing of any post", async () => {
    const html = await shell();
    expect(await shell()).toBe(html);
    expect(html.replace(/<script>[\s\S]*<\/script>/, "")).toBe(
      '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>',
    );
  });

  it("says it is ready, then writes the first code its parent sends and no other", async () => {
    const { parent, sent, written, send } = await runShell();
    expect(sent).toEqual([RAW_PREVIEW_READY]);

    send({}, { type: RAW_PREVIEW_HTML, html: "<p>stranger</p>" });
    send(parent, "noise");
    send(parent, null);
    expect(written).toEqual([]);

    send(parent, { type: RAW_PREVIEW_HTML, html: "<p>one</p>" });
    send(parent, { type: RAW_PREVIEW_HTML, html: "<p>two</p>" });
    expect(written).toEqual(["<p>one</p>"]);
  });
});
