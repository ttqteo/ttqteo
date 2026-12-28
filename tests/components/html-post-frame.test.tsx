import { render } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it } from "vitest";
import { HtmlPostFrame } from "@/components/html-post-frame";
import { HTML_PAGE_HEADERS, HTML_POST_SANDBOX } from "@/lib/html-post";

const frame = (container: HTMLElement) => container.querySelector("iframe")!;

describe("HtmlPostFrame", () => {
  it("has the title, the address and the sandbox", () => {
    const { container } = render(<HtmlPostFrame title="My page" src="/raw/x" className="h-full" />);
    const el = frame(container);
    expect(el.getAttribute("title")).toBe("My page");
    expect(el.getAttribute("src")).toBe("/raw/x");
    expect(el.getAttribute("sandbox")).toBe(HTML_POST_SANDBOX);
    expect(el.className).toBe("h-full");
  });

  it("is white with a light color scheme whatever the site theme is", () => {
    const { container } = render(<HtmlPostFrame title="t" src="/raw/x" />);
    const { style } = frame(container);
    expect(style.backgroundColor).toBe("white");
    expect(style.colorScheme).toBe("light");
  });

  it("hands the iframe to frameRef", () => {
    const ref = createRef<HTMLIFrameElement>();
    const { container } = render(<HtmlPostFrame title="t" src="/raw/x" frameRef={ref} />);
    expect(ref.current).toBe(frame(container));
  });

  // The one test that must fail if the page could ever act as the admin.
  it("never allows the page the site's origin", () => {
    const { container } = render(<HtmlPostFrame title="t" src="/raw/x" />);
    for (const value of [
      HTML_POST_SANDBOX,
      HTML_PAGE_HEADERS["Content-Security-Policy"],
      frame(container).getAttribute("sandbox") ?? "",
    ]) {
      expect(value).not.toContain("allow-same-origin");
    }
  });
});
