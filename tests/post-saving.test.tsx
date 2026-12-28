import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useCallback, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditorHeader, LeaveDialog, SaveNotices } from "@/app/admin/edit/[id]/editor-chrome";
import { usePostSaving, type PostFields } from "@/app/admin/edit/[id]/use-post-saving";
import { readEditorDraft } from "@/lib/editor-draft";

const { router, toast } = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));

const V1 = "2026-12-16T03:28:47.586552+00:00";
const V2 = "2026-12-16T03:30:00.000001+00:00";
const AUTOSAVE_MS = 5000;
const REASON = "trang quá lớn";

type PageProps = {
  postId?: string | null;
  newDraftSlot?: string;
  /** The hook's `refuse`, told the text on screen as a page would know it. */
  refuse?: (content: string, publish: boolean | null) => string | null;
  uploading?: boolean;
};

/** The smallest writing page: one text box over the hook and the chrome. */
function Page({ postId = "p1", newDraftSlot, refuse, uploading }: PageProps) {
  const [post, setPost] = useState<PostFields>({
    title: "Bài",
    slug: "bai",
    description: "",
    content: "",
    tags: "",
  });
  const buildPayload = useCallback(() => ({ ...post }), [post]);
  const saving = usePostSaving({
    postId,
    isNew: postId === null,
    version: postId === null ? null : V1,
    initialPublished: false,
    post,
    setPost,
    buildPayload,
    newDraftSlot,
    refuse: refuse && ((publish) => refuse(post.content, publish)),
    uploading,
  });
  return (
    <>
      <EditorHeader saving={saving} />
      <SaveNotices saving={saving} />
      <LeaveDialog saving={saving} />
      <textarea
        aria-label="code"
        value={post.content}
        onChange={(event) => setPost({ ...post, content: event.target.value })}
      />
    </>
  );
}

const settle = async () => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
};
const wait = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  await settle();
};
const type = (value: string) =>
  fireEvent.change(screen.getByLabelText("code"), { target: { value } });
const press = async (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await settle();
};
const code = () => (screen.getByLabelText("code") as HTMLTextAreaElement).value;

/** Refuses any text that holds "big", for autosave and both buttons, while `limit.on`. */
const refuseBig = (limit: { on: boolean }) => (content: string) =>
  limit.on && content.includes("big") ? REASON : null;

let fetchMock: ReturnType<typeof vi.fn>;
const sent = () =>
  fetchMock.mock.calls.map(([, init]) => JSON.parse(String((init as RequestInit).body)));

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  router.push.mockClear();
  router.replace.mockClear();
  toast.success.mockClear();
  toast.error.mockClear();
  fetchMock = vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ id: "p1", updated_at: V2 }),
  }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("refuse", () => {
  it("keeps a refused autosave in the local draft, sends nothing and says why", async () => {
    render(<Page refuse={refuseBig({ on: true })} />);
    await settle();

    type("big page");
    await wait(AUTOSAVE_MS * 3);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(readEditorDraft("p1")?.content).toBe("big page");
    expect(screen.getByText(REASON)).toBeTruthy();
    expect(screen.getByTitle(REASON)).toBeTruthy();
  });

  it("sends nothing from a refused button, and shows the reason in a toast", async () => {
    render(<Page refuse={refuseBig({ on: true })} />);
    await settle();

    type("big page");
    await press("Save Draft");
    await press("Publish");

    expect(fetchMock).not.toHaveBeenCalled();
    expect(toast.error.mock.calls).toEqual([[REASON], [REASON]]);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("asks a button save with what it would publish, and an autosave with null", async () => {
    const refuse = vi.fn((_content: string, publish: boolean | null) =>
      publish === true ? REASON : null,
    );
    render(<Page refuse={refuse} />);
    await settle();
    expect(refuse).toHaveBeenLastCalledWith("", null);

    type("words");
    await press("Publish");
    expect(refuse).toHaveBeenCalledWith("words", true);
    expect(fetchMock).not.toHaveBeenCalled();

    await press("Save Draft");
    expect(refuse).toHaveBeenCalledWith("words", false);
    expect(sent()).toMatchObject([{ content: "words", is_published: false }]);
  });

  it("sends again once the text no longer has the reason", async () => {
    render(<Page refuse={refuseBig({ on: true })} />);
    await settle();

    type("big page");
    await wait(AUTOSAVE_MS);
    type("small page");
    expect(screen.queryByText(REASON)).toBeNull();
    await wait(AUTOSAVE_MS);

    expect(sent()).toEqual([expect.objectContaining({ content: "small page", expected_updated_at: V1 })]);
  });

  it("sends the same text once the reason is gone without a change of it", async () => {
    const limit = { on: true };
    const view = render(<Page refuse={refuseBig(limit)} />);
    await settle();

    type("big page");
    await wait(AUTOSAVE_MS);
    expect(fetchMock).not.toHaveBeenCalled();

    limit.on = false;
    view.rerender(<Page refuse={refuseBig(limit)} />);
    await wait(AUTOSAVE_MS);

    expect(sent()).toEqual([expect.objectContaining({ content: "big page", expected_updated_at: V1 })]);
    expect(screen.queryByText(REASON)).toBeNull();
  });
});

describe("uploading", () => {
  const NOTICE = "Ảnh đang tải lên. Đợi tải xong rồi lưu.";
  /** The leave guard of a closed or reloaded tab, as the browser would ask it. */
  const unloadPrevented = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const clickLink = async () => {
    fireEvent.click(screen.getByText("elsewhere"));
    await settle();
  };
  const withLink = (uploading: boolean, postId: string | null = "p1") => (
    <>
      <a href="/admin">elsewhere</a>
      <Page postId={postId} uploading={uploading} />
    </>
  );

  it("sends nothing for a new post while an upload runs, and sends it once the upload ended", async () => {
    const view = render(<Page postId={null} uploading />);
    await settle();
    type("words");

    await press("Save Draft");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(toast.error.mock.calls).toEqual([[NOTICE]]);

    view.rerender(<Page postId={null} uploading={false} />);
    await press("Save Draft");
    expect(sent()).toMatchObject([{ content: "words" }]);
  });

  it("saves a post that has an id while an upload runs", async () => {
    render(<Page postId="p1" uploading />);
    await settle();
    type("words");

    await press("Save Draft");

    expect(sent()).toMatchObject([{ content: "words" }]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("does not save and leave while an upload runs, and keeps the dialog open", async () => {
    render(withLink(true));
    await settle();
    type("words");
    await clickLink();

    await press("Lưu nháp rồi thoát");

    expect(fetchMock).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(toast.error.mock.calls).toEqual([[NOTICE]]);
  });

  it("guards unchanged text only while an upload runs", async () => {
    const view = render(withLink(true));
    await settle();

    expect(unloadPrevented()).toBe(true);
    await clickLink();
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    await press("Ở lại");

    view.rerender(withLink(false));
    await settle();
    expect(unloadPrevented()).toBe(false);
    await clickLink();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  /** A server whose answers wait for `land`, for a save that is still in flight. */
  const slowServer = () => {
    const waiting: (() => void)[] = [];
    fetchMock.mockImplementation(async () => {
      await new Promise<void>((resolve) => waiting.push(resolve));
      return { ok: true, status: 200, json: async () => ({ id: "p9", updated_at: V2 }) };
    });
    return {
      land: async () => {
        waiting.shift()?.();
        await settle();
      },
    };
  };
  const newPost = (uploading: boolean) => <Page postId={null} newDraftSlot="html" uploading={uploading} />;

  it.each(["Save Draft", "Publish"])(
    "holds the move to the new address when an upload starts during the first save (%s)",
    async (button) => {
      const server = slowServer();
      const view = render(newPost(false));
      await settle();
      type("words");
      await press(button);
      view.rerender(newPost(true));
      await server.land();
      await wait(AUTOSAVE_MS * 2);
      expect(router.replace).not.toHaveBeenCalled();

      // The count of uploads ends just before the tag goes in.
      view.rerender(newPost(false));
      type("words <img>");
      await settle();

      expect(router.replace.mock.calls).toEqual([["/admin/edit/p9"]]);
      expect(sent()).toHaveLength(1);
      // The page that opens reads its draft by the id, and offers the image there.
      expect(readEditorDraft("p9")).toMatchObject({ content: "words <img>", updatedAt: V2 });
      expect(readEditorDraft("html")).toBeNull();
    },
  );

  it("moves once a second save has landed too, and leaves no old draft behind", async () => {
    const server = slowServer();
    const view = render(newPost(false));
    await settle();
    type("words");
    await press("Save Draft");
    type("more words");
    view.rerender(newPost(true));
    await server.land();
    expect(readEditorDraft("p9")?.content).toBe("more words");

    await press("Save Draft");
    view.rerender(newPost(false));
    await settle();
    expect(router.replace).not.toHaveBeenCalled();
    await server.land();
    await settle();

    expect(sent()).toMatchObject([{ content: "words" }, { content: "more words" }]);
    expect(router.replace.mock.calls).toEqual([["/admin/edit/p9"]]);
    expect(readEditorDraft("p9")).toBeNull();
  });

  it("does not move to the new address after the author chose to leave", async () => {
    const server = slowServer();
    // Not /admin: the test above has let a click go there, and a link to the
    // page the author is on is not leaving.
    const page = (uploading: boolean) => (
      <>
        <a href="/admin/tasks">elsewhere</a>
        {newPost(uploading)}
      </>
    );
    const view = render(page(false));
    await settle();
    type("words");
    await press("Save Draft");
    view.rerender(page(true));
    await server.land();

    await clickLink();
    await press("Thoát không lưu");
    view.rerender(page(false));
    await settle();

    expect(router.push.mock.calls).toEqual([["/admin/tasks"]]);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("does not reload from the conflict notice while an upload runs", async () => {
    const reload = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, reload } as Location);
    fetchMock.mockImplementation(async () => ({ ok: false, status: 409, json: async () => ({}) }));
    const view = render(<Page uploading />);
    await settle();
    type("words");
    await press("Save Draft");
    toast.error.mockClear();

    await press("Tải lại trang");
    expect(reload).not.toHaveBeenCalled();
    expect(toast.error.mock.calls).toEqual([[NOTICE]]);
    expect(unloadPrevented()).toBe(true);

    view.rerender(<Page uploading={false} />);
    await press("Tải lại trang");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(unloadPrevented()).toBe(false);
  });
});

describe("newDraftSlot", () => {
  const writeDraft = async (slot: string | undefined, text: string) => {
    render(<Page postId={null} newDraftSlot={slot} />);
    await settle();
    type(text);
    await wait(AUTOSAVE_MS);
    cleanup();
  };

  it("keeps the drafts of new posts of different slots apart", async () => {
    await writeDraft("html", "an HTML page");

    expect(readEditorDraft("html")?.content).toBe("an HTML page");
    expect(readEditorDraft(null)).toBeNull();

    // A new post of today's slot is not offered it.
    render(<Page postId={null} />);
    await settle();
    expect(screen.queryByRole("button", { name: "Khôi phục" })).toBeNull();
    cleanup();

    await writeDraft(undefined, "normal words");
    render(<Page postId={null} newDraftSlot="html" />);
    await settle();
    await press("Khôi phục");
    expect(code()).toBe("an HTML page");
  });

  it("drops only its own draft on 'Bỏ qua'", async () => {
    await writeDraft(undefined, "normal words");
    await writeDraft("html", "an HTML page");

    render(<Page postId={null} newDraftSlot="html" />);
    await settle();
    await press("Bỏ qua");

    expect(readEditorDraft("html")).toBeNull();
    expect(readEditorDraft(null)?.content).toBe("normal words");
  });

  it("leaves a post that has an id in the slot of its id", async () => {
    render(<Page postId="p1" newDraftSlot="html" />);
    await settle();
    fetchMock.mockImplementation(async () => ({ ok: false, status: 500, json: async () => ({}) }));
    type("words");
    await wait(AUTOSAVE_MS);

    expect(readEditorDraft("p1")?.content).toBe("words");
    expect(readEditorDraft("html")).toBeNull();
  });
});
