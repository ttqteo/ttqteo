"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Set like a figure in the printed paper: two rules, no box and no ground. */
export const FIGURE = "border-y border-foreground/80 py-7 sm:py-9";
export const CAPTION = "mt-8 max-w-[68ch] font-serif text-base italic leading-snug text-muted-foreground";

/** Runs `onSeen` once when the element comes into view. Without motion it never runs. */
export function useSeen<T extends HTMLElement>(onArm: (node: T) => void, onSeen: (node: T) => void) {
  const ref = useRef<T>(null);
  const callbacks = useRef({ onArm, onSeen });

  useEffect(() => {
    const node = ref.current;
    if (!node || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Already on screen: leave it as it is, it would only blink.
    if (node.getBoundingClientRect().top < window.innerHeight) return;
    callbacks.current.onArm(node);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        callbacks.current.onSeen(node);
      },
      { threshold: 0.3 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return ref;
}

/**
 * A figure whose `fx-*` parts (globals.css) play once when it comes into view.
 * It is complete from the start, and stays so without script or motion.
 */
export function Stage({ caption, children }: { caption: string; children: ReactNode }) {
  const ref = useSeen<HTMLElement>(
    (node) => (node.dataset.fx = "armed"),
    (node) => (node.dataset.fx = "play"),
  );
  return (
    <figure ref={ref} className={FIGURE}>
      {children}
      <figcaption className={CAPTION}>{caption}</figcaption>
    </figure>
  );
}

/** When a part of a figure plays, in ms after the figure comes into view. */
export const after = (ms: number) => ({ animationDelay: `${ms}ms` });
