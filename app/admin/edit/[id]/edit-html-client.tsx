"use client";

/**
 * The writing page of a post that is a whole HTML page: its code on the left,
 * the page a reader would see on the right. Saving, the notices and the leave
 * dialog are today's editor's (use-post-saving.ts, editor-chrome.tsx).
 */

// Types only: a value import would put CodeMirror in the chunk of this route.
import type { HtmlCodeBoxHandle } from "@/components/html-code-box";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useImageUpload } from "@/components/use-image-upload";
import { useIsMobile } from "@/hooks/use-mobile";
import { editorTitle } from "@/lib/editor-title";
import { HTML_POST_MAX_BYTES, htmlPostBytes, htmlPostMegabytes, tooLargeMessage } from "@/lib/html-post";
import { hrefForPost } from "@/lib/tags";
import { cn } from "@/lib/utils";
import { CodeXmlIcon, ImageIcon, Loader2Icon } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  DESCRIPTION_MAX,
  EditorHeader,
  LeaveDialog,
  SaveNotices,
  TITLE_MAX,
  useSlugFromTitle,
} from "./editor-chrome";
import { usePostSaving, type PostFields } from "./use-post-saving";

const loading = (text: string) =>
  function Loading() {
    return (
      <div className="flex h-full w-full items-center justify-center font-mono text-sm text-muted-foreground">
        {text}
      </div>
    );
  };

const HtmlCodeBox = dynamic(() => import("@/components/html-code-box").then((m) => m.HtmlCodeBox), {
  ssr: false,
  loading: loading("loading editor..."),
});
const HtmlPreview = dynamic(() => import("@/components/html-preview").then((m) => m.HtmlPreview), {
  ssr: false,
  loading: loading("loading preview..."),
});

/**
 * The local draft of a new HTML post. A slot of its own: in the one of a new
 * normal post, each editor would offer the other's text.
 */
const NEW_DRAFT_SLOT = "new-html";

const TABS = [
  { key: "write", label: "Viết" },
  { key: "preview", label: "Xem trước" },
] as const;

const LABEL = "flex min-w-0 flex-col gap-1.5 text-xs text-muted-foreground";
const BOX =
  "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-2.5 text-sm text-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring";

type HtmlPostData = {
  id: string;
  title: string;
  slug: string;
  description: string;
  content: string;
  is_published: boolean;
  /** Read only here: a save never sends it, so a chapter stays a chapter. */
  type?: "article" | "guide";
  tags: string;
  /** The version of the post, as the string the database sent (see lib/post-saver.ts). */
  updated_at?: string;
};

export default function EditHtmlClient({
  initialData,
  isNew,
}: {
  initialData?: HtmlPostData;
  isNew: boolean;
}) {
  const [post, setPost] = useState<PostFields>({
    title: initialData?.title ?? "",
    slug: initialData?.slug ?? "",
    description: initialData?.description ?? "",
    content: initialData?.content ?? "",
    tags: initialData?.tags ?? "",
  });
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("write");
  const phone = useIsMobile();
  const box = useRef<HtmlCodeBoxHandle>(null);
  const picker = useRef<HTMLInputElement>(null);
  const { uploadImage, isUploading } = useImageUpload();

  // The kind is set when the post is created and never sent again.
  const buildPayload = useCallback(
    () => (isNew ? { ...post, type: "article", format: "html" } : { ...post }),
    [post, isNew],
  );

  // Counted once per text: `refuse` is asked on every render.
  const bytes = useMemo(() => htmlPostBytes(post.content), [post.content]);
  const refuse = (publish: boolean | null) => {
    if (bytes > HTML_POST_MAX_BYTES) {
      // The header has room for a few words; a button has a toast.
      return publish === null
        ? `nặng ${htmlPostMegabytes(bytes)} MB, quá ${HTML_POST_MAX_BYTES / 1024 / 1024} MB`
        : tooLargeMessage(bytes);
    }
    return publish && !post.content.trim() ? "Chưa có mã HTML nên chưa đăng được." : null;
  };

  const saving = usePostSaving({
    postId: initialData?.id ?? null,
    isNew,
    version: initialData?.updated_at ?? null,
    initialPublished: initialData?.is_published ?? false,
    post,
    setPost,
    buildPayload,
    newDraftSlot: NEW_DRAFT_SLOT,
    refuse,
    uploading: isUploading,
  });

  // "/blog/", or "/series/<topic>/" for a chapter: the address without its slug.
  const addressPrefix = hrefForPost({ slug: "", type: initialData?.type ?? "article", tags: post.tags });

  const touchSlug = useSlugFromTitle({ title: post.title, isNew, setPost });

  useEffect(() => {
    document.title = editorTitle(post.title);
  }, [post.title]);

  const copyHtml = async () => {
    try {
      // No clipboard API on plain HTTP and in old Safari.
      if (!navigator.clipboard) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(post.content);
      toast.success("Đã copy HTML");
    } catch {
      toast.error("Không copy được");
    }
  };

  const set = (patch: Partial<PostFields>) => setPost((prev) => ({ ...prev, ...patch }));

  return (
    // Stops at the admin side rail, --admin-side-w (app/admin/layout.tsx), and
    // starts under the admin toolbar. Fixed, so only the two panes scroll.
    <div className="fixed inset-y-0 left-0 right-[var(--admin-side-w,0px)] z-40 flex flex-col bg-background pt-[36px]">
      <EditorHeader
        saving={saving}
        className="shrink-0"
        beforeMenu={
          <>
            <input
              ref={picker}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                // So that choosing the same file again is a change.
                event.target.value = "";
                setTab("write");
                box.current?.insertImages(files);
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9 shrink-0"
              aria-label="Chèn ảnh"
              title="Chèn ảnh"
              onClick={() => picker.current?.click()}
            >
              {isUploading ? (
                <Loader2Icon className="h-4 w-4 animate-spin" />
              ) : (
                <ImageIcon className="h-4 w-4" />
              )}
            </Button>
          </>
        }
        menuItems={
          <DropdownMenuItem disabled={!post.content} onSelect={() => void copyHtml()}>
            <CodeXmlIcon className="mr-2 h-4 w-4" />
            Copy HTML
          </DropdownMenuItem>
        }
      />

      <LeaveDialog saving={saving} />

      <div className="shrink-0 px-4 pt-3 empty:hidden">
        <SaveNotices saving={saving} />
      </div>

      <div className="grid shrink-0 grid-cols-2 gap-3 border-b px-4 pb-4 pt-3 md:flex md:gap-4">
        <label className={cn(LABEL, "col-span-2 md:flex-[3_1_0]")}>
          Tiêu đề
          <input
            type="text"
            value={post.title}
            maxLength={TITLE_MAX}
            onChange={(event) => set({ title: event.target.value })}
            className={BOX}
          />
        </label>
        <label className={cn(LABEL, "col-span-2 md:flex-[4_1_0]")}>
          Mô tả
          <input
            type="text"
            value={post.description}
            maxLength={DESCRIPTION_MAX}
            onChange={(event) => set({ description: event.target.value })}
            className={BOX}
          />
        </label>
        <label className={cn(LABEL, "md:flex-[4_1_0]")}>
          Đường dẫn
          <span className={cn(BOX, "flex items-center font-mono text-[13px] focus-within:ring-1 focus-within:ring-ring")}>
            <span className="shrink-0 text-muted-foreground">{addressPrefix}</span>
            <input
              type="text"
              value={post.slug}
              onChange={(event) => {
                touchSlug();
                set({ slug: event.target.value });
              }}
              className="min-w-0 flex-1 bg-transparent outline-none"
            />
          </span>
        </label>
        <label className={cn(LABEL, "md:flex-[2_1_0]")}>
          Tag
          <input
            type="text"
            value={post.tags ?? ""}
            onChange={(event) => set({ tags: event.target.value })}
            className={BOX}
          />
        </label>
      </div>

      <div role="tablist" className="flex shrink-0 gap-1 border-b px-4 py-1.5 md:hidden">
        {TABS.map(({ key, label }) => (
          <Button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            variant={tab === key ? "secondary" : "ghost"}
            size="sm"
            className="h-8 flex-1 text-xs"
            onClick={() => setTab(key)}
          >
            {label}
          </Button>
        ))}
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Hidden on a phone's preview tab, not unmounted: unmounting would
            throw away the undo history. */}
        <div className={cn("min-h-0 min-w-0 flex-1 md:border-r", tab === "preview" && "max-md:hidden")}>
          <HtmlCodeBox
            value={post.content}
            onChange={(content) => set({ content })}
            upload={uploadImage}
            handleRef={box}
          />
        </div>
        {/* On a phone the page's script runs only while its tab is open. */}
        {(!phone || tab === "preview") && (
          <div className={cn("min-h-0 min-w-0 flex-1 bg-muted/40", tab === "write" && "max-md:hidden")}>
            <HtmlPreview
              html={post.content}
              title={post.title || "Xem trước"}
              fit={phone ? "actual" : "desktop"}
            />
          </div>
        )}
      </div>
    </div>
  );
}
