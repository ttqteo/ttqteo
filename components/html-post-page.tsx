import { HtmlPostFrame } from "@/components/html-post-frame";
import { NavbarLikeButton } from "@/components/like-button";
import { ViewTracker } from "@/components/view-tracker";

/**
 * An HTML post on /blog/<slug> or /series/<topic>/<slug>: its frame under the
 * site's bar, and under the frame the `footer`, which only a chapter has.
 * The class `html-post-page` is what tells globals.css to give the shell the
 * height of the window and the frame what the bar leaves of it.
 */
export function HtmlPostPage({
  slug,
  title,
  src,
  footer,
}: {
  slug: string;
  title: string;
  src: string;
  footer?: React.ReactNode;
}) {
  return (
    <div className="html-post-page flex min-h-0 flex-1 flex-col">
      <div className="relative min-h-0 flex-1">
        <HtmlPostFrame title={title} src={src} className="absolute inset-0 h-full w-full border-0" />
      </div>
      {footer}
      <NavbarLikeButton slug={slug} />
      <ViewTracker slug={slug} />
    </div>
  );
}
