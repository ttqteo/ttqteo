import { cleanup, render } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewTracker } from "@/components/view-tracker";

const send = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }));
const sent = () => send.mock.calls.map(([, init]) => JSON.parse(String(init.body)));

const cameFrom = (referrer: string) =>
  Object.defineProperty(document, "referrer", { value: referrer, configurable: true });

beforeEach(() => {
  send.mockClear();
  vi.stubGlobal("fetch", send);
  window.sessionStorage.clear();
  cameFrom("");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ViewTracker", () => {
  it("sends the post and where the reader came from, and nothing about the address they were on", () => {
    cameFrom("https://www.google.com/search?q=private+words");
    render(<ViewTracker slug="java-oop" />);
    expect(send).toHaveBeenCalledTimes(1);
    const [url, init] = send.mock.calls[0];
    expect(url).toBe("/api/views");
    expect(init).toMatchObject({ method: "POST", keepalive: true });
    expect(sent()).toEqual([{ slug: "java-oop", source: "search" }]);
  });

  it("counts a post once in a browser session, also when React runs the effect twice", () => {
    const first = render(
      <StrictMode>
        <ViewTracker slug="java-oop" />
      </StrictMode>,
    );
    first.unmount();
    render(<ViewTracker slug="java-oop" />);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("counts the next post of the session as coming from this site", () => {
    // Moving between pages here does not change document.referrer.
    cameFrom("https://www.google.com/");
    const { rerender } = render(<ViewTracker slug="java-oop" />);
    rerender(<ViewTracker slug="java-memory" />);
    expect(sent()).toEqual([
      { slug: "java-oop", source: "search" },
      { slug: "java-memory", source: "site" },
    ]);
  });

  it("still counts when the browser blocks storage", () => {
    vi.spyOn(window.sessionStorage, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(window.sessionStorage, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    render(<ViewTracker slug="java-oop" />);
    expect(sent()).toEqual([{ slug: "java-oop", source: "direct" }]);
  });

  it("draws nothing and stays quiet when the request fails", async () => {
    send.mockRejectedValueOnce(new Error("offline"));
    const { container } = render(<ViewTracker slug="java-oop" />);
    await Promise.resolve();
    expect(container).toBeEmptyDOMElement();
  });
});
