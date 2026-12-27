"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { HtmlPostFrame } from "@/components/html-post-frame";
import { Navbar } from "@/components/navbar";
import { RAW_PREVIEW_HTML, RAW_PREVIEW_PATH, RAW_PREVIEW_READY } from "@/lib/raw-preview";

/** A reader's desktop window, bar included: the size of the design board. */
const DESKTOP = { width: 1280, height: 860 };
const SETTLE_MS = 500;

const never = () => () => {};

/**
 * One frame, one text. The shell asks once it has loaded and is answered once:
 * whatever the page written into it sends later is ignored.
 */
function PreviewFrame({ html, title }: { html: string; title: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const sent = useRef(false);

  // A layout effect, so it listens before the frame can have loaded.
  useLayoutEffect(() => {
    function answer(event: MessageEvent) {
      const target = frame.current?.contentWindow;
      if (sent.current || !target || event.source !== target) return;
      if (event.data !== RAW_PREVIEW_READY) return;
      sent.current = true;
      target.postMessage({ type: RAW_PREVIEW_HTML, html }, "*");
    }
    window.addEventListener("message", answer);
    return () => window.removeEventListener("message", answer);
  }, [html]);

  return (
    <HtmlPostFrame
      frameRef={frame}
      title={title}
      src={RAW_PREVIEW_PATH}
      className="block min-h-0 w-full flex-1 border-0"
    />
  );
}

/**
 * The code in the box as a reader would see it, under the site's bar.
 * `desktop` draws a desktop window scaled down to the pane, so the page lays
 * itself out for the desktop width. `actual` uses the pane's own width.
 */
export function HtmlPreview({
  html,
  title,
  fit,
}: {
  html: string;
  title: string;
  fit: "desktop" | "actual";
}) {
  // Each text gets a new frame: in the same one it would meet its own `const`
  // declarations and add a Back step.
  const [shown, setShown] = useState({ html, version: 0 });
  useEffect(() => {
    if (html === shown.html) return;
    const timer = setTimeout(() => setShown({ html, version: shown.version + 1 }), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [html, shown]);

  const pane = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = pane.current;
    if (!el || fit !== "desktop") return;
    const measure = () =>
      setScale(Math.min(1, el.clientWidth / DESKTOP.width, el.clientHeight / DESKTOP.height));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [fit]);

  // Not in server HTML: that frame could load, and ask, before anyone listens.
  const inBrowser = useSyncExternalStore(never, () => true, () => false);

  return (
    <div ref={pane} className="relative h-full w-full overflow-hidden">
      <div
        data-testid="preview-window"
        className={
          fit === "desktop"
            ? "absolute left-0 top-0 flex origin-top-left flex-col"
            : "flex h-full flex-col"
        }
        style={fit === "desktop" ? { ...DESKTOP, transform: `scale(${scale})` } : undefined}
      >
        <div inert className="shrink-0">
          <Navbar className="relative" current="/blog" />
        </div>
        {inBrowser && <PreviewFrame key={shown.version} html={shown.html} title={title} />}
      </div>
    </div>
  );
}
