"use client";

import { Button } from "@/components/ui/button";
import { keepLike, likeIdOf, subscribeLikes } from "@/lib/liked-posts";
import { cn } from "@/lib/utils";
import { HeartIcon } from "lucide-react";
import { useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";

/**
 * Likes a post, and takes the like back. The reader sees only their own: how
 * many there are is on /admin/stats. `compact` leaves the words out.
 */
export function LikeButton({ slug, compact = false }: { slug: string; compact?: boolean }) {
  const liked = useSyncExternalStore(
    subscribeLikes,
    () => likeIdOf(slug) !== null,
    () => false,
  );
  const sending = useRef(false);

  async function toggle() {
    if (sending.current) return;
    sending.current = true;
    const before = likeIdOf(slug);
    const id = before ?? crypto.randomUUID();
    keepLike(slug, before ? null : id);
    const saved = await fetch("/api/likes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug, id, liked: !before }),
      // Sent even when the reader leaves at once.
      keepalive: true,
    }).then(
      (response) => response.ok,
      () => false,
    );
    if (!saved) {
      keepLike(slug, before);
      toast.error("That was not saved. Please try again.");
    }
    sending.current = false;
  }

  return (
    <Button
      variant="ghost"
      size={compact ? "icon" : "sm"}
      aria-label="Like this post"
      aria-pressed={liked}
      onClick={toggle}
      className={cn(
        // No background: a liked heart has the brand color, which the accent hides.
        "hover:bg-transparent hover:text-brand",
        !compact && "-ml-3 h-11 gap-2 font-mono text-[13px] font-normal text-muted-foreground",
        liked && "text-brand",
      )}
    >
      <HeartIcon aria-hidden className={cn("h-[1.1rem] w-[1.1rem]", liked && "fill-current")} />
      {!compact && "like this post"}
    </Button>
  );
}

const never = () => () => {};
const placeInBar = () => document.querySelector(".site-navbar [data-post-actions]");
const noBarOnServer = () => null;

/** The like button of an HTML post, in the site's bar: the post itself fills the window under it. */
export function NavbarLikeButton({ slug }: { slug: string }) {
  const place = useSyncExternalStore(never, placeInBar, noBarOnServer);
  return place && createPortal(<LikeButton slug={slug} compact />, place);
}
