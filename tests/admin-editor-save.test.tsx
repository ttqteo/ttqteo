import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readEditorDraft, saveEditorDraft } from "@/lib/editor-draft";
import { TooltipProvider } from "@/components/ui/tooltip";

const { router, toast } = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));
vi.mock("sonner", () => ({ toast }));
// The editor and the board are what this page loads lazily and what weighs the
// most. Typing goes through a plain textarea that calls `onChange` the way the
// real editor does.
vi.mock("tldraw", () => ({ Tldraw: () => null }));
vi.mock("tldraw/tldraw.css", () => ({}));
vi.mock("@/components/post-body", () => ({ PostBody: () => null }));
vi.mock("@/components/simple-editor", () => ({
  SimpleEditor: ({
    content,
    onChange,
  }: {
    content: string;
    onChange: (content: string) => void;
  }) => (
    <textarea
      aria-label="editor"
      value={content}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));

import EditPostClient from "@/app/admin/edit/[id]/edit-post-client";

const V1 = "2026-12-16T03:28:47.586552+00:00";
const AUTOSAVE_MS = 5000;

type Call = { url: string; method: string; body: Record<string, unknown> };

/**
 * The part of the server the editor talks to: it answers a PUT with the new
 * version when the one sent is the row's, and with a 409 when it is not.
 */
function fakeServer(startVersion = V1) {
  let version = startVersion;
  let n = 0;
  const calls: Call[] = [];
  // While holding, the server has done its part (the write is made, the version
  // moves on) but the answer does not reach the tab until `release()`: the
  // request is in flight, and the author can type in the meantime.
  let holding = false;
  const gates: Array<() => void> = [];
  const bump = () => {
    n += 1;
    version = `2026-12-16T03:30:${String(n).padStart(2, "0")}.000001+00:00`;
    return version;
  };
  const reply = (status: number, body: unknown) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const call: Call = {
      url,
      method: init?.method ?? "GET",
      body: JSON.parse(String(init?.body ?? "{}")),
    };
    calls.push(call);
    const answer =
      call.method === "POST"
        ? reply(200, { id: "new-1", updated_at: bump() })
        : call.body.expected_updated_at !== version
          ? reply(409, {
              error: "Bài viết đã được sửa ở nơi khác.",
              code: "changed_elsewhere",
              updated_at: version,
            })
          : reply(200, { id: "p1", updated_at: bump() });
    if (holding) await new Promise<void>((resolve) => gates.push(resolve));
    return answer;
  });
  return {
    calls,
    fetchMock,
    get version() {
      return version;
    },
    /** A write from Claude, or from another tab. */
    changeElsewhere: () => bump(),
    /** From now on, answers wait for `release()`. */
    hold: () => {
      holding = true;
    },
    /** Lets every held answer through, and stops holding. */
    release: () => {
      holding = false;
      gates.splice(0).forEach((open) => open());
    },
  };
}

const draftPost = {
  id: "p1",
  title: "Bài nháp",
  slug: "2026/12/16/bai-nhap",
  description: "",
  content: "<p>server text</p>",
  is_published: false,
  type: "article" as const,
  tags: "",
  guide_section: null,
  guide_order: null,
  updated_at: V1,
};

type EditorProps = Parameters<typeof EditPostClient>[0];

function renderEditor(props: EditorProps) {
  const view = render(
    <TooltipProvider>
      <EditPostClient {...props} />
    </TooltipProvider>,
  );
  return {
    ...view,
    rerenderWith: (next: EditorProps) =>
      view.rerender(
        <TooltipProvider>
          <EditPostClient {...next} />
        </TooltipProvider>,
      ),
  };
}

/** Lets the lazy editor load and the promises of a save finish. */
const settle = async () => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(0);
  });
};
const wait = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  await settle();
};

const typeContent = (html: string) =>
  fireEvent.change(screen.getByLabelText("editor"), { target: { value: html } });
const press = async (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await settle();
};
const hasButton = (name: string) => screen.queryByRole("button", { name }) !== null;

let server: ReturnType<typeof fakeServer>;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  router.push.mockClear();
  router.replace.mockClear();
  router.refresh.mockClear();
  toast.success.mockClear();
  toast.error.mockClear();
  server = fakeServer();
  vi.stubGlobal("fetch", server.fetchMock);
  // The header watches its title with an observer, which happy-dom does not have.
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("saves of the editor carry the version", () => {
  it("sends the version with an autosave and with the button, and takes the next one from each answer", async () => {
    renderEditor({ isNew: false, initialData: draftPost });
    await settle();
    // The buttons the scripted scenario presses, by the names it uses.
    for (const name of ["Save Draft", "Publish", "Viết", "Xem trước"]) {
      expect(hasButton(name), name).toBe(true);
    }

    typeContent("<p>one</p>");
    await wait(AUTOSAVE_MS);
    expect(server.calls).toHaveLength(1);
    expect(server.calls[0]).toMatchObject({
      url: "/api/posts/p1",
      method: "PUT",
      body: { expected_updated_at: V1, content: "<p>one</p>" },
    });
    const afterAutosave = server.version;
    expect(afterAutosave).not.toBe(V1);

    typeContent("<p>two</p>");
    await press("Save Draft");
    expect(server.calls).toHaveLength(2);
    expect(server.calls[1].body).toMatchObject({
      expected_updated_at: afterAutosave,
      content: "<p>two</p>",
    });
    const afterButton = server.version;

    typeContent("<p>three</p>");
    await wait(AUTOSAVE_MS);
    expect(server.calls).toHaveLength(3);
    expect(server.calls[2].body.expected_updated_at).toBe(afterButton);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("sends no is_published with an autosave, and the state it means with a button", async () => {
    renderEditor({ isNew: false, initialData: draftPost });
    await settle();

    typeContent("<p>one</p>");
    await wait(AUTOSAVE_MS);
    expect(server.calls[0].body).not.toHaveProperty("is_published");

    await press("Save Draft");
    expect(server.calls[1].body.is_published).toBe(false);
  });

  it("does not change what is sent when new props bring a newer version", async () => {
    const view = renderEditor({ isNew: false, initialData: draftPost });
    await settle();

    // `router.refresh()` after another write: the props are newer, the text on screen is not.
    view.rerenderWith({
      isNew: false,
      initialData: { ...draftPost, updated_at: "2026-12-16T09:00:00.000001+00:00" },
    });
    await settle();

    typeContent("<p>mine</p>");
    await press("Save Draft");

    expect(server.calls).toHaveLength(1);
    expect(server.calls[0].body.expected_updated_at).toBe(V1);
  });

  it("makes the second save of a post created by this tab a PUT, with the version of the POST response", async () => {
    renderEditor({ isNew: true });
    await settle();

    fireEvent.change(screen.getByPlaceholderText("Title"), { target: { value: "Bài mới" } });
    await press("Save Draft");

    expect(server.calls).toHaveLength(1);
    expect(server.calls[0]).toMatchObject({ url: "/api/posts", method: "POST" });
    expect(server.calls[0].body).not.toHaveProperty("expected_updated_at");
    expect(router.replace).toHaveBeenCalledWith("/admin/edit/new-1");
    const created = server.version;

    // The URL has not landed yet (`isNew` is still true): the next save must not create again.
    fireEvent.change(screen.getByPlaceholderText("Title"), { target: { value: "Bài mới 2" } });
    await press("Save Draft");

    expect(server.calls).toHaveLength(2);
    expect(server.calls[1]).toMatchObject({ url: "/api/posts/new-1", method: "PUT" });
    expect(server.calls[1].body.expected_updated_at).toBe(created);
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe("a post that changed elsewhere", () => {
  it("stops autosaving after a 409, keeps the typed text in the local draft and says why", async () => {
    renderEditor({ isNew: false, initialData: draftPost });
    await settle();
    server.changeElsewhere();

    typeContent("<p>mine</p>");
    await wait(AUTOSAVE_MS);
    expect(server.calls).toHaveLength(1);

    const notice = screen.getByRole("alert");
    expect(notice.textContent).toContain("Bài viết đã được sửa ở nơi khác");
    expect(hasButton("Tải lại trang")).toBe(true);
    expect(readEditorDraft("p1")).toMatchObject({ content: "<p>mine</p>", updatedAt: V1 });

    // More typing: written to the local draft at once, and nothing is sent.
    typeContent("<p>mine, and more</p>");
    expect(readEditorDraft("p1")).toMatchObject({ content: "<p>mine, and more</p>", updatedAt: V1 });
    await wait(AUTOSAVE_MS * 4);
    expect(server.calls).toHaveLength(1);
  });

  it("takes the 409 of the Save button of a published post the same way", async () => {
    renderEditor({ isNew: false, initialData: { ...draftPost, is_published: true } });
    await settle();
    server.changeElsewhere();

    typeContent("<p>mine</p>");
    await press("Save");

    expect(server.calls).toHaveLength(1);
    expect(screen.getByRole("alert").textContent).toContain("Bài viết đã được sửa ở nơi khác");
    expect(readEditorDraft("p1")?.content).toBe("<p>mine</p>");

    typeContent("<p>mine, and more</p>");
    await wait(AUTOSAVE_MS * 2);
    expect(server.calls).toHaveLength(1);
    expect(readEditorDraft("p1")?.content).toBe("<p>mine, and more</p>");
  });

  it("stays on the page when 'save and leave' ends in a 409, with the notice up", async () => {
    renderEditor({ isNew: false, initialData: draftPost });
    await settle();
    server.changeElsewhere();
    typeContent("<p>mine</p>");

    // A click on a link while the server is behind opens the dialog. The back
    // arrow is found as the scripted scenario (scripts/e2e/steps/20-admin-save.mjs) does.
    const back = document
      .querySelector('a[href="/admin"] svg.lucide-arrow-left')
      ?.closest("a") as HTMLElement;
    expect(back).toBeTruthy();
    fireEvent.click(back);
    await settle();
    expect(screen.getByText("Rời khỏi trang?")).toBeTruthy();

    await press("Lưu nháp rồi thoát");

    expect(server.calls).toHaveLength(1);
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.queryByText("Rời khỏi trang?")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Bài viết đã được sửa ở nơi khác");
  });

  it("reloads from the notice without the browser's leave prompt", async () => {
    const reload = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({
      ...window.location,
      reload,
    } as Location);

    renderEditor({ isNew: false, initialData: draftPost });
    await settle();
    server.changeElsewhere();
    typeContent("<p>mine</p>");
    await wait(AUTOSAVE_MS);

    // Control: with the server behind, leaving any other way does ask.
    const asked = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(asked);
    expect(asked.defaultPrevented).toBe(true);

    await press("Tải lại trang");
    expect(reload).toHaveBeenCalledTimes(1);
    const reloading = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(reloading);
    expect(reloading.defaultPrevented).toBe(false);
  });
});

describe("a draft restored from another version", () => {
  const body = {
    title: draftPost.title,
    description: "",
    content: "<p>old local text</p>",
    tags: "",
    slug: draftPost.slug,
  };

  it("says first that the server text is newer, and sends nothing until a save button is pressed", async () => {
    saveEditorDraft("p1", body, Date.now(), "2026-12-01T00:00:00.000001+00:00");
    renderEditor({ isNew: false, initialData: draftPost });
    await settle();

    const banner = screen.getByText(/Bản trên server mới hơn/);
    expect(banner.closest("div")?.textContent).toMatch(/^Bản trên server mới hơn bản nháp này\./);

    await press("Khôi phục");
    expect((screen.getByLabelText("editor") as HTMLTextAreaElement).value).toBe(
      "<p>old local text</p>",
    );
    expect(screen.getByText("chờ bấm Lưu")).toBeTruthy();

    typeContent("<p>old local text, edited</p>");
    await wait(AUTOSAVE_MS * 3);
    expect(server.calls).toHaveLength(0);
    // The draft keeps the version the text was written on, so a reload still knows.
    expect(readEditorDraft("p1")).toMatchObject({
      content: "<p>old local text, edited</p>",
      updatedAt: "2026-12-01T00:00:00.000001+00:00",
    });

    await press("Save Draft");
    expect(server.calls).toHaveLength(1);
    expect(server.calls[0].body).toMatchObject({
      expected_updated_at: V1,
      content: "<p>old local text, edited</p>",
    });
    expect(screen.queryByText("chờ bấm Lưu")).toBeNull();
    expect(readEditorDraft("p1")).toBeNull();

    // A good save by button ends the wait: autosave works again.
    typeContent("<p>after the save</p>");
    await wait(AUTOSAVE_MS);
    expect(server.calls).toHaveLength(2);
  });

  it("counts a draft from before the version was stored as written on another version", async () => {
    saveEditorDraft("p1", body, Date.now());
    renderEditor({ isNew: false, initialData: draftPost });
    await settle();

    expect(screen.getByText(/Bản trên server mới hơn/)).toBeTruthy();
    await press("Khôi phục");
    typeContent("<p>x</p>");
    await wait(AUTOSAVE_MS * 2);
    expect(server.calls).toHaveLength(0);
  });

  it("restores a draft of this version as before, and autosave goes on", async () => {
    saveEditorDraft("p1", body, Date.now(), V1);
    renderEditor({ isNew: false, initialData: draftPost });
    await settle();

    expect(screen.queryByText(/Bản trên server mới hơn/)).toBeNull();
    await press("Khôi phục");
    expect(screen.queryByText("chờ bấm Lưu")).toBeNull();

    await wait(AUTOSAVE_MS);
    expect(server.calls).toHaveLength(1);
    expect(server.calls[0].body.content).toBe("<p>old local text</p>");
  });
});

/** Whether the browser would be asked before it closes the tab. */
const askedBeforeLeaving = () => {
  const leaving = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(leaving);
  return leaving.defaultPrevented;
};

describe("text typed while a save is in flight", () => {
  it("stays guarded and in the local draft after a button save of a draft post, and the autosave then sends it", async () => {
    renderEditor({ isNew: false, initialData: draftPost });
    await settle();

    typeContent("<p>one</p>");
    server.hold();
    await press("Save Draft");
    expect(server.calls).toHaveLength(1);
    expect(server.calls[0].body.content).toBe("<p>one</p>");

    typeContent("<p>two</p>");
    server.release();
    await settle();

    // The answer holds "one": "two" is on neither the server nor, until now, in the draft.
    expect(askedBeforeLeaving()).toBe(true);
    expect(readEditorDraft("p1")?.content).toBe("<p>two</p>");
    expect(server.calls).toHaveLength(1);
    const afterAnswer = server.version;

    await wait(AUTOSAVE_MS);
    expect(server.calls).toHaveLength(2);
    expect(server.calls[1]).toMatchObject({
      method: "PUT",
      body: { content: "<p>two</p>", expected_updated_at: afterAnswer },
    });
    expect(server.calls[1].body).not.toHaveProperty("is_published");
    // Now the server holds it: the guards go off and the draft is gone.
    expect(askedBeforeLeaving()).toBe(false);
    expect(readEditorDraft("p1")).toBeNull();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("stays guarded and in the local draft after an autosave, and the next autosave sends it", async () => {
    renderEditor({ isNew: false, initialData: draftPost });
    await settle();

    typeContent("<p>one</p>");
    server.hold();
    await wait(AUTOSAVE_MS);
    expect(server.calls).toHaveLength(1);
    expect(server.calls[0].body.content).toBe("<p>one</p>");

    typeContent("<p>two</p>");
    server.release();
    await settle();

    expect(askedBeforeLeaving()).toBe(true);
    expect(readEditorDraft("p1")?.content).toBe("<p>two</p>");
    expect(server.calls).toHaveLength(1);
    const afterAnswer = server.version;

    await wait(AUTOSAVE_MS);
    expect(server.calls).toHaveLength(2);
    expect(server.calls[1].body).toMatchObject({
      content: "<p>two</p>",
      expected_updated_at: afterAnswer,
    });
    expect(askedBeforeLeaving()).toBe(false);
    expect(readEditorDraft("p1")).toBeNull();
  });

  it("stays guarded and in the local draft after a button save of a published post, and autosave sends nothing", async () => {
    renderEditor({ isNew: false, initialData: { ...draftPost, is_published: true } });
    await settle();

    typeContent("<p>one</p>");
    server.hold();
    await press("Save");
    expect(server.calls).toHaveLength(1);

    typeContent("<p>two</p>");
    server.release();
    await settle();

    expect(askedBeforeLeaving()).toBe(true);
    expect(readEditorDraft("p1")?.content).toBe("<p>two</p>");

    await wait(AUTOSAVE_MS * 3);
    expect(server.calls).toHaveLength(1);
    expect(askedBeforeLeaving()).toBe(true);
    expect(readEditorDraft("p1")?.content).toBe("<p>two</p>");
  });

  it("clears the guards and the local draft when nothing was typed during the save", async () => {
    renderEditor({ isNew: false, initialData: draftPost });
    await settle();

    typeContent("<p>one</p>");
    expect(askedBeforeLeaving()).toBe(true);
    server.hold();
    await press("Save Draft");
    server.release();
    await settle();

    expect(server.calls).toHaveLength(1);
    expect(askedBeforeLeaving()).toBe(false);
    expect(readEditorDraft("p1")).toBeNull();

    // And nothing is left over to send.
    await wait(AUTOSAVE_MS * 2);
    expect(server.calls).toHaveLength(1);
  });

  it("clears them the same way after an autosave that nothing was typed during", async () => {
    renderEditor({ isNew: false, initialData: draftPost });
    await settle();

    typeContent("<p>one</p>");
    server.hold();
    await wait(AUTOSAVE_MS);
    server.release();
    await settle();

    expect(server.calls).toHaveLength(1);
    expect(askedBeforeLeaving()).toBe(false);
    expect(readEditorDraft("p1")).toBeNull();
  });

  it("runs an autosave that came due during a button save once that save ends", async () => {
    renderEditor({ isNew: false, initialData: draftPost });
    await settle();

    typeContent("<p>one</p>");
    server.hold();
    await press("Save Draft");
    expect(server.calls).toHaveLength(1);
    // The server made the write, so this is the version the held answer carries.
    const inTheAnswer = server.version;

    // The timer for "two" runs out while the button save is still in flight.
    typeContent("<p>two</p>");
    await wait(AUTOSAVE_MS * 2);
    expect(server.calls).toHaveLength(1);
    // Nothing is sent, but the text is not left with nothing holding it.
    expect(readEditorDraft("p1")?.content).toBe("<p>two</p>");

    server.release();
    await settle();

    // No new wait: the idle time is already over.
    expect(server.calls).toHaveLength(2);
    expect(server.calls[1].body).toMatchObject({
      content: "<p>two</p>",
      expected_updated_at: inTheAnswer,
    });
    expect(server.calls[1].body).not.toHaveProperty("is_published");
    expect(askedBeforeLeaving()).toBe(false);
    expect(readEditorDraft("p1")).toBeNull();
  });

  it("puts text typed while a new post is created in the draft of the post it became", async () => {
    renderEditor({ isNew: true });
    await settle();

    fireEvent.change(screen.getByPlaceholderText("Title"), { target: { value: "Bài mới" } });
    server.hold();
    await press("Save Draft");
    expect(server.calls[0]).toMatchObject({ url: "/api/posts", method: "POST" });

    fireEvent.change(screen.getByPlaceholderText("Title"), {
      target: { value: "Bài mới, viết tiếp" },
    });
    server.release();
    await settle();

    // The page that replaces this one reads the draft of the new id.
    expect(router.replace).toHaveBeenCalledWith("/admin/edit/new-1");
    expect(askedBeforeLeaving()).toBe(true);
    expect(readEditorDraft("new-1")).toMatchObject({
      title: "Bài mới, viết tiếp",
      updatedAt: server.version,
    });
  });

  it("keeps the text of a post that autosaves to the local draft only when the save in flight was Publish", async () => {
    renderEditor({ isNew: false, initialData: draftPost });
    await settle();

    typeContent("<p>one</p>");
    server.hold();
    await press("Publish");
    expect(server.calls[0].body.is_published).toBe(true);

    typeContent("<p>two</p>");
    server.release();
    await settle();

    // The tab now acts as a live post: guarded, in the draft, and nothing sent.
    expect(hasButton("Unpublish")).toBe(true);
    expect(askedBeforeLeaving()).toBe(true);
    await wait(AUTOSAVE_MS * 2);
    expect(server.calls).toHaveLength(1);
    expect(readEditorDraft("p1")?.content).toBe("<p>two</p>");
  });
});

describe("the published state follows the button saves", () => {
  it("acts as a live post after Publish, with no autosave to the server, and as a draft again after Unpublish", async () => {
    renderEditor({ isNew: false, initialData: draftPost });
    await settle();
    expect(hasButton("Save Draft")).toBe(true);

    await press("Publish");
    expect(server.calls).toHaveLength(1);
    expect(server.calls[0].body.is_published).toBe(true);
    expect(hasButton("Save")).toBe(true);
    expect(hasButton("Unpublish")).toBe(true);
    expect(hasButton("Save Draft")).toBe(false);

    typeContent("<p>typed after publishing</p>");
    await wait(AUTOSAVE_MS * 3);
    expect(server.calls).toHaveLength(1);
    expect(readEditorDraft("p1")?.content).toBe("<p>typed after publishing</p>");

    await press("Unpublish");
    expect(server.calls).toHaveLength(2);
    expect(server.calls[1].body.is_published).toBe(false);
    expect(hasButton("Save Draft")).toBe(true);
    expect(hasButton("Publish")).toBe(true);

    typeContent("<p>typed after unpublishing</p>");
    await wait(AUTOSAVE_MS);
    expect(server.calls).toHaveLength(3);
    expect(server.calls[2].body).not.toHaveProperty("is_published");
    expect(server.calls[2].body.content).toBe("<p>typed after unpublishing</p>");
  });
});
