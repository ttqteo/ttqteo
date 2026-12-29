import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));
vi.mock("next/navigation", () => ({ usePathname: () => "/blog/x" }));

import { HtmlPostPage } from "@/components/html-post-page";
import { LikeButton } from "@/components/like-button";
import { Navbar } from "@/components/navbar";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const send = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }));
const sent = () => send.mock.calls.map(([, init]) => JSON.parse(String(init.body)));
const heart = () => screen.getByRole("button", { name: "Like this post" });
/** Clicks, and waits for the answer to be dealt with. */
const click = () => act(async () => void fireEvent.click(heart()));

beforeEach(() => {
  send.mockClear();
  toastError.mockClear();
  vi.stubGlobal("fetch", send);
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("LikeButton", () => {
  it("sends a like with an id of its own, and stays on after a reload", async () => {
    const first = render(<LikeButton slug="java-oop" />);
    expect(heart()).toHaveAttribute("aria-pressed", "false");
    await click();
    expect(heart()).toHaveAttribute("aria-pressed", "true");
    expect(send.mock.calls[0]).toMatchObject(["/api/likes", { method: "POST", keepalive: true }]);
    expect(sent()).toEqual([{ slug: "java-oop", id: expect.stringMatching(UUID), liked: true }]);

    first.unmount();
    render(<LikeButton slug="java-oop" />);
    expect(heart()).toHaveAttribute("aria-pressed", "true");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("takes the same like back on a second click", async () => {
    render(<LikeButton slug="java-oop" />);
    await click();
    await click();
    expect(heart()).toHaveAttribute("aria-pressed", "false");
    const [like, unlike] = sent();
    expect(unlike).toEqual({ slug: "java-oop", id: like.id, liked: false });
  });

  it("keeps the likes of two posts apart, with no id they share", async () => {
    const { rerender } = render(<LikeButton slug="java-oop" />);
    await click();
    rerender(<LikeButton slug="java-memory" />);
    expect(heart()).toHaveAttribute("aria-pressed", "false");
    await click();
    expect(sent()[0].id).not.toBe(sent()[1].id);
  });

  it("goes back and says so when the like was not saved", async () => {
    send.mockResolvedValueOnce(new Response(null, { status: 502 }));
    render(<LikeButton slug="java-oop" />);
    await click();
    await waitFor(() => expect(heart()).toHaveAttribute("aria-pressed", "false"));
    expect(toastError).toHaveBeenCalledTimes(1);

    send.mockRejectedValueOnce(new Error("offline"));
    await click();
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(2));
    expect(heart()).toHaveAttribute("aria-pressed", "false");
  });

  it("sends one request for a quick double click", async () => {
    let answer = (_: Response) => {};
    send.mockReturnValueOnce(new Promise<Response>((resolve) => (answer = resolve)));
    render(<LikeButton slug="java-oop" />);
    fireEvent.click(heart());
    fireEvent.click(heart());
    await act(async () => answer(new Response(null, { status: 204 })));
    expect(sent().map((body) => body.liked)).toEqual([true]);
    expect(heart()).toHaveAttribute("aria-pressed", "true");
  });

  it("works for the visit when the browser blocks storage", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    render(<LikeButton slug="blocked-post" />);
    await click();
    expect(heart()).toHaveAttribute("aria-pressed", "true");
    await click();
    expect(sent()[1]).toEqual({ ...sent()[0], liked: false });
  });
});

describe("the like button of an HTML post", () => {
  const page = (
    <>
      <Navbar />
      <HtmlPostPage slug="2026/12/27/hash" title="Vòng hash" src="/raw/2026/12/27/hash" />
    </>
  );

  it("sits in the site's bar, because the page fills the window", async () => {
    const { container } = render(page);
    expect(container.querySelector(".site-navbar")).toContainElement(heart());
    send.mockClear(); // the view of the post
    await click();
    expect(sent()).toMatchObject([{ slug: "2026/12/27/hash", liked: true }]);
  });

  it("leaves the bar with the post", () => {
    const { rerender } = render(page);
    rerender(<Navbar />);
    expect(screen.queryByRole("button", { name: "Like this post" })).toBeNull();
  });

  it("is not in the server's markup, which has no bar to put it in", () => {
    expect(renderToString(page)).not.toContain("Like this post");
  });
});
