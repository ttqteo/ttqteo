import type { Ref } from "react";
import { HTML_POST_SANDBOX } from "@/lib/html-post";

/**
 * The only <iframe> of an HTML post, on the public page and in the preview. It
 * sets the sandbox and the colors itself, so the two cannot differ. White and
 * light whatever the theme: a page that sets no background would otherwise
 * change with the site's theme button.
 */
export function HtmlPostFrame({
  title,
  src,
  className,
  frameRef,
}: {
  title: string;
  src: string;
  className?: string;
  frameRef?: Ref<HTMLIFrameElement>;
}) {
  return (
    <iframe
      ref={frameRef}
      title={title}
      src={src}
      sandbox={HTML_POST_SANDBOX}
      className={className}
      style={{ backgroundColor: "white", colorScheme: "light" }}
    />
  );
}
