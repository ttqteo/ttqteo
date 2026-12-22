import { useCallback, useSyncExternalStore } from "react";
import type { Lang } from "@/data/papers/types";

const listeners = new Set<() => void>();
/** Holds the choice for this visit when the browser blocks localStorage. */
const unsaved = new Map<string, Lang>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function read(key: string): Lang {
  const kept = unsaved.get(key);
  if (kept) return kept;
  try {
    return localStorage.getItem(key) === "vi" ? "vi" : "en";
  } catch {
    return "en"; // storage is blocked, so there is no saved choice
  }
}

function write(key: string, lang: Lang) {
  try {
    localStorage.setItem(key, lang);
    unsaved.delete(key);
  } catch {
    unsaved.set(key, lang);
  }
  for (const listener of listeners) listener();
}

/**
 * The language of one paper page, remembered per page. The server and the first
 * client render are both English; a saved Vietnamese choice follows right after
 * hydration, so the two never disagree.
 */
export function usePaperLang(paperId: string) {
  const key = `paper-lang:${paperId}`;
  const lang = useSyncExternalStore<Lang>(
    subscribe,
    () => read(key),
    () => "en",
  );
  const setLang = useCallback((next: Lang) => write(key, next), [key]);
  return [lang, setLang] as const;
}
