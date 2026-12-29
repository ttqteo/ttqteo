"use client";

import { viewSourceOf } from "@/lib/post-views";
import { useEffect } from "react";

/** The posts this browser session has counted, as a JSON list of slugs. */
const SEEN_KEY = "ttqteo:viewed-posts";

function readSeen(): string[] {
  try {
    const seen: unknown = JSON.parse(window.sessionStorage.getItem(SEEN_KEY) ?? "[]");
    return Array.isArray(seen) ? seen : [];
  } catch {
    return [];
  }
}

function countView(slug: string): void {
  const seen = readSeen();
  if (seen.includes(slug)) return;
  // The router does not change document.referrer, so past the first post of a
  // session it still names the place that led to the first one.
  const source =
    seen.length > 0 ? "site" : viewSourceOf(document.referrer, window.location.hostname);
  try {
    window.sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen, slug]));
  } catch {
    /* blocked: a reload counts again */
  }
  fetch("/api/views", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ slug, source }),
    // Sent even when the reader leaves at once.
    keepalive: true,
  }).catch(() => {});
}

/**
 * Counts one view of a post, for /admin/stats. It has to run in the browser:
 * the post pages are cached, so the server does not see each visit.
 */
export function ViewTracker({ slug }: { slug: string }) {
  useEffect(() => countView(slug), [slug]);
  return null;
}
