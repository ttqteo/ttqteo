"use client";

import { useEffect } from "react";

/**
 * One IntersectionObserver for every `.reveal` on the page.
 *
 * Deliberately not a component per revealed element: that would make each
 * scene a client component for the sake of three lines of effect, and the
 * homepage is otherwise entirely server-rendered. Scenes stay server
 * components and just carry `className="reveal"`; this wrapper finds them.
 *
 * The hidden state lives in globals.css, so nothing can flash in before the
 * observer attaches. If IntersectionObserver is missing, everything is shown
 * at once rather than left invisible.
 */
export function RevealRoot({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>(".reveal"));
    if (nodes.length === 0) return;

    const showAll = () => nodes.forEach((n) => n.classList.add("is-in"));

    if (typeof IntersectionObserver === "undefined") {
      showAll();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-in");
          observer.unobserve(entry.target);
        }
      },
      // A scene counts as arrived once its top edge is a little way up the
      // viewport, so it is already settled by the time the eye reaches it.
      { rootMargin: "0px 0px -12% 0px", threshold: 0.05 },
    );

    for (const node of nodes) {
      // Anything already on screen at load (the name, the first scene) must
      // not wait for a scroll that may never come.
      const box = node.getBoundingClientRect();
      if (box.top < window.innerHeight) node.classList.add("is-in");
      else observer.observe(node);
    }

    return () => observer.disconnect();
  }, []);

  return <>{children}</>;
}
