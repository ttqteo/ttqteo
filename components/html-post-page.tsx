import { HtmlPostFrame } from "@/components/html-post-frame";

/**
 * An HTML post on /blog/<slug> or /series/<topic>/<slug>: nothing but its frame
 * under the site's bar.
 * The class `html-post-page` is what tells globals.css to give the shell the
 * height of the window and the frame what the bar leaves of it.
 */
export function HtmlPostPage({ title, src }: { title: string; src: string }) {
  return (
    <div className="html-post-page relative min-h-0 flex-1">
      <HtmlPostFrame title={title} src={src} className="absolute inset-0 h-full w-full border-0" />
    </div>
  );
}
