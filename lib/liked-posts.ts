const KEY = "ttqteo:liked-posts";

type Likes = Record<string, string>;

const listeners = new Set<() => void>();
/** Holds the likes of this visit when the browser blocks localStorage. */
let unsaved: Likes | null = null;

function read(): Likes {
  if (unsaved) return unsaved;
  try {
    const likes: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "{}");
    return likes && typeof likes === "object" ? (likes as Likes) : {};
  } catch {
    return {};
  }
}

/** For useSyncExternalStore. A like in another tab shows here too. */
export function subscribeLikes(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** The id this browser liked the post with, or null. */
export function likeIdOf(slug: string): string | null {
  return read()[slug] ?? null;
}

/** Keeps the id of a like, or with null forgets it. */
export function keepLike(slug: string, id: string | null): void {
  const { [slug]: _, ...others } = read();
  const likes = id === null ? others : { ...others, [slug]: id };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(likes));
    unsaved = null;
  } catch {
    unsaved = likes;
  }
  for (const listener of listeners) listener();
}
