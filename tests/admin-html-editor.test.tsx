import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveEditorDraft } from "@/lib/editor-draft";
import { HTML_POST_MAX_BYTES } from "@/lib/html-post";

const { router, toast, rows } = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn() },
  rows: new Map<string, Record<string, unknown>>(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router, redirect: vi.fn() }));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("tldraw", () => ({ Tldraw: () => null }));
vi.mock("tldraw/tldraw.css", () => ({}));
vi.mock("@/lib/supabase-server", () => ({
  getUser: async () => ({ id: "u1" }),
  isAdmin: async () => true,
  createSupabaseServerClient: async () => ({
    from: () => ({
      select: () => ({
        eq: (_column: string, id: string) => ({ single: async () => ({ data: rows.get(id) ?? null }) }),
      }),
    }),
  }),
}));
// The code box and the preview load lazily and need a real browser. Typing goes
// through a plain textarea that calls `onChange` as the box does.
vi.mock("@/components/html-code-box", () => ({
  HtmlCodeBox: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <textarea aria-label="Mã HTML" value={value} onChange={(event) => onChange(event.target.value)} />
  ),
}));
vi.mock("@/components/html-preview", () => ({ HtmlPreview: () => null }));
vi.mock("@/components/use-image-upload", () => ({
  useImageUpload: () => ({ uploadImage: vi.fn(), isUploading: false }),
}));

import EditHtmlClient from "@/app/admin/edit/[id]/edit-html-client";
import EditPostClient from "@/app/admin/edit/[id]/edit-post-client";
import EditPostPage from "@/app/admin/edit/[id]/page";

const V1 = "2026-12-27T03:28:47.586552+00:00";
const V2 = "2026-12-27T03:30:00.000001+00:00";
const AUTOSAVE_MS = 5000;

const htmlPost = {
  id: "p1",
  title: "Bài HTML",
  slug: "2026/12/27/bai-html",
  description: "",
  content: "<p>server</p>",
  is_published: false,
  tags: "",
  updated_at: V1,
};

let calls: { url: string; method: string; body: Record<string, unknown> }[] = [];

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

const field = (name: string) => screen.getByLabelText(name, { exact: false });
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const press = async (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await settle();
};

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  rows.clear();
  calls = [];
  router.replace.mockClear();
  toast.success.mockClear();
  toast.error.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ url, method, body: JSON.parse(String(init?.body ?? "{}")) });
      return { ok: true, status: 200, json: async () => ({ id: method === "POST" ? "new-1" : "p1", updated_at: V2 }) };
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("which writing page opens", () => {
  const open = async (id: string, query: { format?: string } = {}) =>
    (await EditPostPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve(query) })).type;

  it("is today's editor for a normal post and for a new one", async () => {
    rows.set("n1", { id: "n1", title: "Normal", format: "normal" });
    rows.set("old", { id: "old", title: "A row from before the column" });
    expect(await open("n1")).toBe(EditPostClient);
    expect(await open("old")).toBe(EditPostClient);
    expect(await open("new")).toBe(EditPostClient);
  });

  it("is the HTML page for an HTML post and for new?format=html", async () => {
    rows.set("h1", { id: "h1", title: "Html", format: "html" });
    expect(await open("h1")).toBe(EditHtmlClient);
    expect(await open("new", { format: "html" })).toBe(EditHtmlClient);
  });
});

describe("the address of the post", () => {
  it("is under /blog for an article, and under its series for a chapter", async () => {
    rows.set("a1", { ...htmlPost, id: "a1", format: "html", type: "article", tags: "java-core" });
    rows.set("g1", { ...htmlPost, id: "g1", format: "html", type: "guide", tags: "java-core" });
    const open = async (id: string) =>
      EditPostPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) });

    const { unmount } = render(await open("a1"));
    await settle();
    expect(screen.getByText("/blog/")).toBeInTheDocument();
    unmount();

    render(await open("g1"));
    await settle();
    expect(screen.getByText("/series/java-core/")).toBeInTheDocument();
    expect(screen.queryByText("/blog/")).toBeNull();
  });
});

describe("the bodies of the saves", () => {
  it("creates a new post as an HTML article", async () => {
    render(<EditHtmlClient isNew />);
    await settle();

    type("Tiêu đề", "Vòng hash");
    type("Mô tả", "Mô tả ngắn");
    type("Đường dẫn", "2026/12/27/vong-hash");
    type("Tag", "system-design");
    type("Mã HTML", "<!doctype html><p>hi</p>");
    await press("Save Draft");

    expect(calls).toEqual([
      {
        url: "/api/posts",
        method: "POST",
        body: {
          title: "Vòng hash",
          description: "Mô tả ngắn",
          slug: "2026/12/27/vong-hash",
          tags: "system-design",
          content: "<!doctype html><p>hi</p>",
          type: "article",
          format: "html",
          is_published: false,
        },
      },
    ]);
    expect(router.replace).toHaveBeenCalledWith("/admin/edit/new-1");
  });

  it("sends the text and the version of an existing post, and no kind", async () => {
    render(<EditHtmlClient isNew={false} initialData={htmlPost} />);
    await settle();

    type("Mã HTML", "<p>new</p>");
    await wait(AUTOSAVE_MS);

    expect(calls).toEqual([
      {
        url: "/api/posts/p1",
        method: "PUT",
        body: {
          title: "Bài HTML",
          description: "",
          slug: "2026/12/27/bai-html",
          tags: "",
          content: "<p>new</p>",
          expected_updated_at: V1,
        },
      },
    ]);
  });

  it("keeps the length limits of today's fields", async () => {
    render(<EditHtmlClient isNew />);
    await settle();
    expect(field("Tiêu đề")).toHaveAttribute("maxlength", "160");
    expect(field("Mô tả")).toHaveAttribute("maxlength", "320");
  });
});

describe("what is refused is not sent", () => {
  const tooBig = "a".repeat(HTML_POST_MAX_BYTES + 1);

  it("a page over the limit, by the buttons and by autosave", async () => {
    render(<EditHtmlClient isNew={false} initialData={htmlPost} />);
    await settle();

    type("Mã HTML", tooBig);
    await wait(AUTOSAVE_MS);
    expect(screen.getByText("nặng 2.01 MB, quá 2 MB")).toBeInTheDocument();

    await press("Save Draft");
    await press("Publish");
    expect(toast.error).toHaveBeenCalledTimes(2);
    expect(toast.error).toHaveBeenLastCalledWith(
      "Trang HTML nặng 2.01 MB, quá giới hạn 2 MB. Hãy tải ảnh lên bằng nút ảnh thay vì nhúng thẳng vào code.",
    );
    expect(calls).toEqual([]);
  });

  it("publishing while the box is empty", async () => {
    render(<EditHtmlClient isNew={false} initialData={{ ...htmlPost, content: "" }} />);
    await settle();

    await press("Publish");
    expect(toast.error).toHaveBeenCalledWith("Chưa có mã HTML nên chưa đăng được.");
    expect(calls).toEqual([]);

    // A draft may be empty.
    await press("Save Draft");
    expect(calls).toHaveLength(1);
  });
});

describe("the local draft of a new HTML post", () => {
  const body = { title: "Half", description: "", content: "<p>half</p>", tags: "", slug: "" };
  const offer = () => screen.queryByRole("button", { name: "Khôi phục" });

  it("is not the one of a new normal post", async () => {
    saveEditorDraft(null, body);
    render(<EditHtmlClient isNew />);
    await settle();
    expect(offer()).toBeNull();
  });

  it("is offered back to the next new HTML post", async () => {
    render(<EditHtmlClient isNew />);
    await settle();
    type("Mã HTML", "<p>half</p>");
    await wait(AUTOSAVE_MS);
    cleanup();

    render(<EditHtmlClient isNew />);
    await settle();
    expect(offer()).not.toBeNull();
    expect(calls).toEqual([]);
  });
});
