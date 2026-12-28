import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HtmlPreview } from "@/components/html-preview";
import { HTML_POST_SANDBOX } from "@/lib/html-post";
import { RAW_PREVIEW_HTML, RAW_PREVIEW_PATH, RAW_PREVIEW_READY } from "@/lib/raw-preview";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/edit/1" }));

let pane = { width: 696, height: 716 };
const resizes = new Set<() => void>();

beforeEach(() => {
  pane = { width: 696, height: 716 };
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private callback: () => void) {}
      observe() {
        resizes.add(this.callback);
      }
      disconnect() {
        resizes.delete(this.callback);
      }
      unobserve() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => pane.width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => pane.height);
  // happy-dom gives a frame it does not load no window, so each gets a stand-in.
  const windows = new WeakMap<HTMLIFrameElement, object>();
  vi.spyOn(HTMLIFrameElement.prototype, "contentWindow", "get").mockImplementation(function (
    this: HTMLIFrameElement,
  ) {
    if (!windows.has(this)) windows.set(this, { postMessage: vi.fn() });
    return windows.get(this) as Window;
  });
  // happy-dom prints a stack for every frame it will not load.
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const frames = () => document.querySelectorAll("iframe");

/** The window of the current frame, with its messages recorded. */
function frameWindow() {
  const win = frames()[0].contentWindow!;
  const post = vi.mocked(win.postMessage);
  return { win, post };
}

function message(source: unknown, data: unknown = RAW_PREVIEW_READY) {
  const event = new MessageEvent("message", { data });
  Object.defineProperty(event, "source", { value: source });
  act(() => {
    window.dispatchEvent(event);
  });
}

const sent = (html: string) => [{ type: RAW_PREVIEW_HTML, html }, "*"];

describe("HtmlPreview", () => {
  it("frames the shell with the sandbox of the public page", () => {
    render(<HtmlPreview html="<p>a</p>" title="My page" fit="desktop" />);
    const [frame] = frames();
    expect(frame.getAttribute("src")).toBe(RAW_PREVIEW_PATH);
    expect(frame.getAttribute("sandbox")).toBe(HTML_POST_SANDBOX);
    expect(frame.getAttribute("title")).toBe("My page");
  });

  it("gives the frame the code only once it said it is ready, and only once", () => {
    render(<HtmlPreview html="<p>a</p>" title="t" fit="desktop" />);
    const { win, post } = frameWindow();
    expect(post).not.toHaveBeenCalled();

    message(window);
    message(win, "something else");
    expect(post).not.toHaveBeenCalled();

    message(win);
    expect(post.mock.calls).toEqual([sent("<p>a</p>")]);

    message(win);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("makes one new frame for quick changes, half a second after the last", () => {
    vi.useFakeTimers();
    const view = render(<HtmlPreview html="a" title="t" fit="desktop" />);
    const first = frames()[0];
    const type = (html: string) => view.rerender(<HtmlPreview html={html} title="t" fit="desktop" />);

    type("ab");
    act(() => vi.advanceTimersByTime(400));
    type("abc");
    act(() => vi.advanceTimersByTime(499));
    expect(frames()[0]).toBe(first);

    act(() => vi.advanceTimersByTime(1));
    expect(frames()).toHaveLength(1);
    const second = frames()[0];
    expect(second).not.toBe(first);

    const { win, post } = frameWindow();
    message(win);
    expect(post.mock.calls).toEqual([sent("abc")]);

    act(() => vi.advanceTimersByTime(5000));
    expect(frames()[0]).toBe(second);
  });

  it("shows the site bar over the page, inert, with blog marked", () => {
    render(<HtmlPreview html="a" title="t" fit="desktop" />);
    const bar = document.querySelector("header")!;
    expect(bar.closest("[inert]")).not.toBeNull();
    // Not the classes globals.css moves under the toolbar or hides in /admin.
    expect(bar).not.toHaveClass("site-navbar", "sticky");
    expect(bar).toHaveClass("h-14", "border-b");
    expect(screen.getByRole("link", { name: "blog" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "about" })).not.toHaveAttribute("aria-current");
  });

  it("fits a 1280 x 860 window to the pane, never above its own size", () => {
    render(<HtmlPreview html="a" title="t" fit="desktop" />);
    const desktop = screen.getByTestId("preview-window");
    expect(desktop.style.width).toBe("1280px");
    expect(desktop.style.height).toBe("860px");
    expect(desktop.style.transform).toBe(`scale(${696 / 1280})`);

    pane = { width: 1280, height: 430 };
    act(() => resizes.forEach((resize) => resize()));
    expect(desktop.style.transform).toBe("scale(0.5)");

    pane = { width: 2000, height: 1200 };
    act(() => resizes.forEach((resize) => resize()));
    expect(desktop.style.transform).toBe("scale(1)");
  });

  it("uses the pane's real width when fit is actual", () => {
    render(<HtmlPreview html="a" title="t" fit="actual" />);
    const view = screen.getByTestId("preview-window");
    expect(view.style.width).toBe("");
    expect(view.style.transform).toBe("");
    expect(frames()).toHaveLength(1);
  });
});
