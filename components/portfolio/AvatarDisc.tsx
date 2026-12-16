import Image from "next/image";
import Link from "next/link";

/**
 * The round logo of the site: the avatar in a white disc with a ring that turns
 * `brand` on hover. Home's section bar points it at `#top`, the site bar at `/`.
 *
 * The drawing is black on transparent, so it keeps a white disc in both
 * themes. The scale crops the empty margin around the face. It is a face and
 * not the name because the name is already on screen at poster size on home.
 */
export function AvatarDisc({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      aria-label={label}
      className="block size-9 shrink-0 overflow-hidden rounded-full bg-white ring-1 ring-border transition-shadow hover:ring-brand"
    >
      <Image
        src="/images/avatar.png"
        width={36}
        height={36}
        alt=""
        className="size-full scale-[1.3]"
        priority
      />
    </Link>
  );
}
