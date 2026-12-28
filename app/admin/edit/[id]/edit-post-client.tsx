"use client";

import { FadedScroll } from "@/components/faded-scroll";
// Chỉ lấy kiểu: import giá trị sẽ kéo TipTap về chunk của trang, thứ `dynamic`
// bên dưới tách ra có chủ đích.
import type { SimpleEditorHandle } from "@/components/simple-editor";
import { GUIDE_SERIES, hasTag } from "@/lib/guides";
import {
  DEFAULT_EDITOR_PREFS,
  readEditorPrefs,
  writeEditorPrefs,
  type EditorAlign,
  type EditorPrefs,
  type EditorWidth,
} from "@/lib/editor-prefs";
import { isComposingKey } from "@/lib/editor-keys";
import { editorTitle } from "@/lib/editor-title";
import { cn } from "@/lib/utils";
import {
  DESCRIPTION_MAX,
  EditorHeader,
  LeaveDialog,
  SaveNotices,
  TITLE_MAX,
  useSlugFromTitle,
} from "./editor-chrome";
import { EditorToc } from "./editor-toc";
import { usePostSaving, type PostFields } from "./use-post-saving";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PostBody } from "@/components/post-body";
import { stripPrivateNotes } from "@/lib/private-note";
import { postToMarkdown, postToText } from "@/lib/post-export";
import {
  AlignCenterIcon,
  AlignLeftIcon,
  ArrowUpIcon,
  CheckIcon,
  EyeIcon,
  FileCodeIcon,
  FileTextIcon,
  Loader2Icon,
  PencilIcon,
  PenLineIcon,
  Settings2Icon,
} from "lucide-react";
import "tldraw/tldraw.css";
import dynamic from "next/dynamic";
import { useTheme } from "next-themes";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";

const Tldraw = dynamic(() => import("tldraw").then((m) => m.Tldraw), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center text-muted-foreground text-sm font-mono">
      loading tldraw...
    </div>
  ),
});

// TipTap keo theo ca cay ProseMirror, la phan nang nhat cua route nay. Import
// tinh bat trang phai cho ca graph do compile xong moi ve duoc gi (do duoc 7.5s
// moi lan module editor doi trong dev). Tach chunk giong Tldraw o tren: khung
// trang hien ngay, editor tram vao sau.
const SimpleEditor = dynamic(
  () => import("@/components/simple-editor").then((m) => m.SimpleEditor),
  {
    ssr: false,
    loading: () => (
      <div className="w-full min-h-[max(500px,60vh)] flex items-center justify-center text-muted-foreground text-sm font-mono">
        loading editor...
      </div>
    ),
  },
);

const ALLOWED_TYPES = ["article", "guide"] as const;
type PostType = (typeof ALLOWED_TYPES)[number];

function resolveType(raw: string | undefined): PostType {
  if (raw && (ALLOWED_TYPES as readonly string[]).includes(raw)) {
    return raw as PostType;
  }
  return "article";
}

interface PostData {
  id?: string;
  title: string;
  slug: string;
  description: string;
  content: string;
  is_published: boolean;
  type?: PostType;
  tags?: string;
  guide_section?: string | null;
  guide_order?: number | null;
  /** The version of the post, as the string the database sent (see lib/post-saver.ts). */
  updated_at?: string;
}

const WIDTH_CLASS: Record<EditorWidth, string> = {
  narrow: "max-w-[720px]",
  wide: "max-w-[1080px]",
};

const ALIGN_CLASS: Record<EditorAlign, string> = {
  center: "mx-auto",
  left: "mr-auto",
};

/**
 * The slug: a plain value until you ask to change it.
 *
 * It was an always-live input, which made the pencil beside it meaningless and
 * put a text field in the way of something you read far more often than you
 * edit. Escape restores what it held when editing started, so a half-typed
 * path can be abandoned rather than only undone.
 */
function SlugField({
  prefix,
  value,
  placeholder,
  onChange,
}: {
  prefix: string;
  value: string;
  placeholder: string;
  onChange: (next: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const before = useRef(value);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  return (
    <div className="text-sm text-muted-foreground flex items-center gap-1">
      <span className="font-mono shrink-0">{prefix}</span>
      <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded bg-muted px-2 py-1 focus-within:ring-1 focus-within:ring-ring">
        {editing ? (
          <input
            ref={inputRef}
            type="text"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onBlur={() => setEditing(false)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                setEditing(false);
              } else if (event.key === "Escape") {
                onChange(before.current);
                setEditing(false);
              }
            }}
            placeholder={placeholder}
            aria-label="Đường dẫn bài viết"
            className="font-mono bg-transparent outline-none min-w-0 flex-1"
          />
        ) : (
          <span className="font-mono truncate min-w-0 flex-1">
            {value || (
              <span className="text-muted-foreground/50">{placeholder}</span>
            )}
          </span>
        )}
        <button
          type="button"
          // Without this the input's blur fires first and unmounts the button
          // mid-click, so the tick never registers.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (!editing) before.current = value;
            setEditing((on) => !on);
          }}
          aria-label={editing ? "Xong" : "Sửa đường dẫn"}
          title={editing ? "Xong" : "Sửa đường dẫn"}
          className="shrink-0 text-muted-foreground/60 transition-colors hover:text-foreground"
        >
          {editing ? (
            <CheckIcon className="w-3.5 h-3.5" />
          ) : (
            <PencilIcon className="w-3.5 h-3.5" />
          )}
        </button>
      </div>
    </div>
  );
}

export default function EditPostClient({
  initialData,
  isNew,
  initialType,
}: {
  initialData?: PostData;
  isNew: boolean;
  initialType?: string;
}) {
  const { resolvedTheme } = useTheme();

  const [showTldraw, setShowTldraw] = useState(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("editor-show-tldraw") === "true";
  });
  // `showTldraw` is the intent; these two are what the DOM needs to animate.
  // The panel has to outlive the intent by one transition so closing slides out
  // instead of vanishing, and it has to mount one frame *before* opening or the
  // browser has no start value to transition from.
  const [panelMounted, setPanelMounted] = useState(showTldraw);
  const [panelOpen, setPanelOpen] = useState(showTldraw);
  const [type, setType] = useState<PostType>(
    resolveType(initialData?.type ?? initialType),
  );
  const [guideSection, setGuideSection] = useState<string>(
    initialData?.guide_section ?? "",
  );
  const [guideOrder, setGuideOrder] = useState<string>(
    initialData?.guide_order != null ? String(initialData.guide_order) : "",
  );
  // Series suy ra từ tag sẵn có; chọn series mới sẽ tự thêm tag khi save.
  const [seriesTag, setSeriesTag] = useState<string>(
    GUIDE_SERIES.find((s) => hasTag({ tags: initialData?.tags }, s.tag))?.tag ??
      "",
  );
  const [post, setPost] = useState<PostFields>({
    title: initialData?.title || "",
    slug: initialData?.slug || "",
    description: initialData?.description || "",
    content: initialData?.content || "",
    tags: initialData?.tags || "",
  });
  // Preview renders through the same PostBody the public page uses, so what is
  // on screen here is what a reader gets rather than an approximation of it.
  // Deliberately not persisted: preview is somewhere you visit and come back
  // from, and reopening a post into it would hide the editor for no reason.
  const [mode, setMode] = useState<"write" | "preview">("write");

  // Layout prefs live in localStorage, which the server cannot see. Reading
  // them during render would desync hydration, so they land after mount and the
  // first paint uses the defaults.
  const [prefs, setPrefs] = useState<EditorPrefs>(DEFAULT_EDITOR_PREFS);
  useEffect(() => {
    setPrefs(readEditorPrefs());
  }, []);
  const updatePrefs = useCallback((patch: Partial<EditorPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      writeEditorPrefs(next);
      return next;
    });
  }, []);

  const PANEL_MS = 300;

  useEffect(() => {
    if (showTldraw) {
      setPanelMounted(true);
      // Opening on the next frame gives the transition a `w-0` to start from.
      const frame = requestAnimationFrame(() => setPanelOpen(true));
      return () => cancelAnimationFrame(frame);
    }
    setPanelOpen(false);
    const timer = setTimeout(() => setPanelMounted(false), PANEL_MS);
    return () => clearTimeout(timer);
  }, [showTldraw]);

  // Show "scroll to top" once user has scrolled past threshold.
  // Split mode scrolls inside a flex container; normal mode scrolls the window.
  const editorColumnRef = useRef<HTMLDivElement | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const scrollToTop = useCallback(() => {
    const col = editorColumnRef.current;
    if (col && col.scrollHeight > col.clientHeight) {
      col.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  useEffect(() => {
    const col = editorColumnRef.current;
    const usesColumn = !!col && col.scrollHeight > col.clientHeight;
    const target: HTMLElement | Window = usesColumn ? col : window;
    const getY = () =>
      usesColumn ? (col as HTMLElement).scrollTop : window.scrollY;
    const onScroll = () => setShowScrollTop(getY() > 400);
    onScroll();
    target.addEventListener("scroll", onScroll, {
      passive: true,
    } as AddEventListenerOptions);
    return () => target.removeEventListener("scroll", onScroll);
  }, [showTldraw]);

  // Tiêu đề tab theo tiêu đề đang gõ. Lúc vào trang thì metadata của route đã
  // đặt đúng nó (xem page.tsx); effect này chỉ để theo kịp khi gõ.
  useEffect(() => {
    document.title = editorTitle(post.title);
  }, [post.title]);

  // Hand the title over to the header once it scrolls away, so there is always
  // something naming the post on screen.
  // Both titles are in the DOM at once, so the handover watches whichever one
  // the current mode is actually showing.
  const writeTitleRef = useRef<HTMLTextAreaElement | null>(null);
  const previewTitleRef = useRef<HTMLHeadingElement | null>(null);
  const [titleInHeader, setTitleInHeader] = useState(false);

  useEffect(() => {
    const el =
      mode === "preview" ? previewTitleRef.current : writeTitleRef.current;
    if (!el) return;
    const col = editorColumnRef.current;
    // Split mode scrolls inside the editor column; normal mode scrolls the
    // window. The observer has to watch whichever one is actually moving.
    const usesColumn = !!col && col.scrollHeight > col.clientHeight;
    const observer = new IntersectionObserver(
      ([entry]) => setTitleInHeader(!entry.isIntersecting),
      {
        root: usesColumn ? col : null,
        // The header floats over the top of the scrollport, so the handover
        // happens when the title slides under it, not when it leaves the
        // viewport entirely.
        rootMargin: "-96px 0px 0px 0px",
        threshold: 0,
      },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [showTldraw, panelMounted, mode]);

  // Editor nằm sau `dynamic`, nên có thể chưa dựng xong khi đã gõ tiêu đề. Lúc
  // đó ref rỗng, và Enter ở tiêu đề hay Tab ở mô tả không đưa đi đâu cả.
  const editorHandleRef = useRef<SimpleEditorHandle | null>(null);

  // Từ Xem trước quay về Viết thì đưa con trỏ về lại chỗ đang viết (xem
  // resumeWriting). Chỉ ở lần chuyển đó: mở trang không được giành focus khỏi
  // ô tiêu đề.
  const previousModeRef = useRef(mode);
  useEffect(() => {
    if (previousModeRef.current === "preview" && mode === "write") {
      editorHandleRef.current?.resume();
    }
    previousModeRef.current = mode;
  }, [mode]);

  // The post without `is_published`: autosave sends it as it is, so it can
  // never publish or unpublish anything, and the buttons add the state they mean.
  const buildPayload = useCallback(
    () => ({
      ...post,
      type,
      tags:
        type === "guide" && seriesTag && !hasTag({ tags: post.tags }, seriesTag)
          ? [post.tags, seriesTag].filter(Boolean).join(", ")
          : post.tags,
      guide_section: type === "guide" && guideSection ? guideSection : null,
      guide_order:
        type === "guide" && guideOrder.trim() !== "" ? Number(guideOrder) : null,
    }),
    [post, type, seriesTag, guideSection, guideOrder],
  );

  // Told by the editor, which holds the upload: the hook for it here would put
  // the image compressor in the first chunk of the route.
  const [uploading, setUploading] = useState(false);

  const saving = usePostSaving({
    postId: initialData?.id ?? null,
    isNew,
    version: initialData?.updated_at ?? null,
    initialPublished: initialData?.is_published ?? false,
    post,
    setPost,
    buildPayload,
    onDraftSaved: () => setMode("preview"),
    uploading,
  });

  const touchSlug = useSlugFromTitle({
    title: post.title,
    isNew,
    flat: type === "guide",
    setPost,
  });

  // Bản đang soạn, kể cả phần chưa lưu: editor đẩy HTML lên `post.content` ở
  // mỗi lần gõ. Ghi chú riêng bị bỏ, như ở màn Xem trước.
  const copyPost = async (format: "markdown" | "text") => {
    const source = {
      title: post.title,
      description: post.description,
      content: post.content,
    };
    const value =
      format === "markdown" ? postToMarkdown(source) : postToText(source);
    try {
      // Safari cũ và trang không chạy HTTPS không có clipboard API. Báo lỗi
      // còn hơn một cái nút trông như đã chạy.
      if (!navigator.clipboard) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(value);
      toast.success(format === "markdown" ? "Đã copy Markdown" : "Đã copy text");
    } catch {
      toast.error("Không copy được");
    }
  };

  // Stay in split layout until the panel has finished sliding out, otherwise the
  // editor would snap back to full width while the board is still on screen.
  const isSplit = showTldraw || panelMounted;

  const nothingToCopy = !post.title.trim() && !post.content.trim();

  return (
    <div
      className={
        isSplit
          ? // Stops at the admin side rail, --admin-side-w (app/admin/layout.tsx).
            "fixed inset-y-0 left-0 right-[var(--admin-side-w,0px)] z-40 bg-background flex flex-col pt-[36px]"
          : "min-h-[80vh]"
      }
    >
      {/* Sticky Top Header */}
      <EditorHeader
        saving={saving}
        className={isSplit ? "flex-shrink-0" : "sticky top-[36px]"}
        title={
          /* Flows at the end of the left group rather than being centred in
             the header. Centring meant reserving a fixed gutter each side,
             and the write/preview toggle pushed the right-hand buttons past
             it, so the title ran underneath them. Last in the group also
             keeps the save status still while the title fades in. */
          <span
            className={cn(
              "hidden min-w-0 truncate font-serif text-sm font-semibold transition-opacity duration-200 motion-reduce:transition-none md:block",
              titleInHeader && post.title ? "opacity-100" : "opacity-0",
            )}
          >
            {post.title}
          </span>
        }
        beforeMenu={
          /* Write / preview. The labels collapse to icons on narrow screens,
             where this has to share the header with delete, save and
             publish. */
          <div className="flex items-center rounded-md border p-0.5">
            <Button
              type="button"
              variant={mode === "write" ? "secondary" : "ghost"}
              size="sm"
              className="h-7 px-2 text-xs"
              aria-pressed={mode === "write"}
              onClick={() => setMode("write")}
            >
              <PencilIcon className="w-3.5 h-3.5 lg:mr-1.5" />
              <span className="hidden lg:inline">Viết</span>
            </Button>
            <Button
              type="button"
              variant={mode === "preview" ? "secondary" : "ghost"}
              size="sm"
              className="h-7 px-2 text-xs"
              aria-pressed={mode === "preview"}
              onClick={() => setMode("preview")}
            >
              <EyeIcon className="w-3.5 h-3.5 lg:mr-1.5" />
              <span className="hidden lg:inline">Xem trước</span>
            </Button>
          </div>
        }
        menuItems={
          <>
            <DropdownMenuItem
              disabled={nothingToCopy}
              onSelect={() => void copyPost("markdown")}
            >
              <FileCodeIcon className="w-4 h-4 mr-2" />
              Copy Markdown
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={nothingToCopy}
              onSelect={() => void copyPost("text")}
            >
              <FileTextIcon className="w-4 h-4 mr-2" />
              Copy text
            </DropdownMenuItem>
          </>
        }
      />

      <LeaveDialog saving={saving} />

      {/* Bottom-right controls — always visible. In split mode they step left of
          the board, because tldraw parks its own watermark in that corner and
          the two were sitting on top of each other. */}
      <div
        className="fixed bottom-4 z-[51] flex flex-col gap-2 transition-[right] duration-300 ease-out motion-reduce:transition-none"
        style={{
          // Clear of the admin side rail, --admin-side-w (app/admin/layout.tsx).
          // With the board open, past the board too: 45% of what the rail leaves.
          right:
            isSplit && panelOpen
              ? "calc(var(--admin-side-w, 0px) + (100% - var(--admin-side-w, 0px)) * 0.45 + 1rem)"
              : "calc(var(--admin-side-w, 0px) + 1rem)",
        }}
      >
        {showScrollTop && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={scrollToTop}
                aria-label="Scroll to top"
              >
                <ArrowUpIcon className="w-4 h-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="left">Scroll to top</TooltipContent>
          </Tooltip>
        )}
        {/* Layout options. Hidden in split mode, where the board owns the
            right-hand side and width/alignment have nothing to act on. */}
        {!isSplit && (
          <Popover>
            <Tooltip>
              <TooltipTrigger asChild>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    // Desktop only: narrow/wide and centre/left have nothing to
                    // do on a column that is already the full width, and the
                    // popover ends up covering the text it exists to arrange.
                    className="hidden lg:inline-flex"
                    aria-label="Tuỳ chọn bố cục"
                  >
                    <Settings2Icon className="w-4 h-4" />
                  </Button>
                </PopoverTrigger>
              </TooltipTrigger>
              <TooltipContent side="left">Bố cục</TooltipContent>
            </Tooltip>
            <PopoverContent side="left" align="end" className="w-60 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="editor-toc-toggle" className="text-sm">
                  Mục lục
                </label>
                <Switch
                  id="editor-toc-toggle"
                  checked={prefs.showToc}
                  onCheckedChange={(checked) =>
                    updatePrefs({ showToc: checked })
                  }
                />
              </div>

              <div className="space-y-1.5">
                <span className="text-sm">Bề rộng</span>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  size="sm"
                  value={prefs.width}
                  onValueChange={(value) =>
                    value && updatePrefs({ width: value as EditorWidth })
                  }
                  className="w-full"
                >
                  <ToggleGroupItem value="narrow" className="flex-1 text-xs">
                    Hẹp
                  </ToggleGroupItem>
                  <ToggleGroupItem value="wide" className="flex-1 text-xs">
                    Rộng
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>

              <div className="space-y-1.5">
                <span className="text-sm">Canh lề</span>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  size="sm"
                  value={prefs.align}
                  onValueChange={(value) =>
                    value && updatePrefs({ align: value as EditorAlign })
                  }
                  className="w-full"
                >
                  <ToggleGroupItem value="center" className="flex-1 text-xs">
                    <AlignCenterIcon className="w-3.5 h-3.5 mr-1" />
                    Giữa
                  </ToggleGroupItem>
                  <ToggleGroupItem value="left" className="flex-1 text-xs">
                    <AlignLeftIcon className="w-3.5 h-3.5 mr-1" />
                    Trái
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
            </PopoverContent>
          </Popover>
        )}

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={showTldraw ? "default" : "outline"}
              size="sm"
              className={cn(!showTldraw && "hidden lg:inline-flex")}
              onClick={() =>
                setShowTldraw((v) => {
                  const next = !v;
                  localStorage.setItem("editor-show-tldraw", String(next));
                  return next;
                })
              }
              aria-label="Toggle tldraw"
            >
              <PenLineIcon
                className={cn(
                  "w-4 h-4 transition-transform duration-300 ease-out motion-reduce:transition-none",
                  showTldraw && "-rotate-12",
                )}
              />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="left">
            {showTldraw ? "Hide drawing board" : "Show drawing board"}
          </TooltipContent>
        </Tooltip>
      </div>

      {/* Main Content */}
      <div
        className={
          isSplit
            ? "relative flex flex-1 overflow-hidden"
            : "py-4 sm:py-8 mx-auto w-full px-4 flex gap-6 lg:gap-10"
        }
      >
        {/* Editor column */}
        <div
          ref={editorColumnRef}
          className={cn(
            "transition-[width] duration-300 ease-out motion-reduce:transition-none",
            // No top padding in split mode: it sits inside the scrollport, so a
            // `sticky top-0` toolbar parks *below* it and leaves a strip where
            // text scrolls past in plain view. The spacing moves onto the first
            // block instead, where it scrolls away like normal content.
            isSplit
              ? panelOpen
                ? "w-[55%] overflow-auto pt-0 pb-8 px-4 sm:px-8 space-y-6"
                : "w-full overflow-auto pt-0 pb-8 px-4 sm:px-8 space-y-6"
              : cn(
                  "flex-1 min-w-0 space-y-6",
                  WIDTH_CLASS[prefs.width],
                  ALIGN_CLASS[prefs.align],
                ),
          )}
        >
          <SaveNotices saving={saving} />

          {mode === "preview" && (
            /* Rendered through the same PostBody the public route uses, so this
               is the real article rather than a second opinion about it. */
            <article className={cn("space-y-4", isSplit && "pt-8")}>
              <h1
                ref={previewTitleRef}
                className="font-serif text-3xl sm:text-4xl font-bold leading-tight"
              >
                {post.title || (
                  <span className="text-muted-foreground/50">
                    Chưa có tiêu đề
                  </span>
                )}
              </h1>
              {post.description && (
                <p className="text-base sm:text-lg text-muted-foreground leading-snug">
                  {post.description}
                </p>
              )}
              {post.tags && (
                <div className="flex flex-wrap gap-1.5">
                  {post.tags
                    .split(",")
                    .map((t) => t.trim())
                    .filter(Boolean)
                    .map((t) => (
                      <span
                        key={t}
                        className="font-mono text-[10px] uppercase tracking-wide text-muted-foreground/70 bg-muted/60 rounded px-1.5 py-0.5"
                      >
                        {t}
                      </span>
                    ))}
                </div>
              )}
              {post.content.trim() ? (
                // Cắt ghi chú riêng như trang công khai, vì preview là bản
                // người đọc nhận. Ghi chú vẫn nằm nguyên trong editor.
                <PostBody html={stripPrivateNotes(post.content)} />
              ) : (
                <p className="text-sm text-muted-foreground">
                  Bài chưa có nội dung.
                </p>
              )}
            </article>
          )}

          {/* Kept mounted while previewing rather than swapped out: unmounting
              tiptap would throw away the undo stack, and preview is exactly
              where an author steps right after a large edit. */}
          <div hidden={mode === "preview"} className="space-y-6">
          {/* Title */}
          <div className={cn("space-y-1", isSplit && "pt-8")}>
            <div className="flex justify-end font-mono text-[10px] text-muted-foreground/60 tabular-nums">
              <span
                className={
                  post.title.length > TITLE_MAX * 0.9 ? "text-amber-500" : ""
                }
              >
                {post.title.length}/{TITLE_MAX}
              </span>
            </div>
            <textarea
              ref={writeTitleRef}
              value={post.title}
              onChange={(e) => setPost({ ...post, title: e.target.value })}
              onKeyDown={(e) => {
                // Enter xong tiêu đề là vào viết luôn. Tiêu đề không có dòng
                // thứ hai: nó hiện trong `<h1>`, nơi xuống dòng chỉ còn là một
                // dấu cách. Tab thì để trình duyệt lo, ô kế tiếp là mô tả.
                if (e.key !== "Enter" || isComposingKey(e.nativeEvent)) return;
                e.preventDefault();
                editorHandleRef.current?.focusStart();
              }}
              placeholder="Title"
              maxLength={TITLE_MAX}
              rows={1}
              className="block w-full text-3xl sm:text-4xl font-serif font-bold py-2 bg-transparent border-none shadow-none outline-none resize-none leading-tight placeholder:text-muted-foreground/50 [field-sizing:content]"
            />
          </div>

          {/* Description / Subtitle */}
          <div className="space-y-1">
            <div className="flex justify-end font-mono text-[10px] text-muted-foreground/60 tabular-nums">
              <span
                className={
                  post.description.length > DESCRIPTION_MAX * 0.9
                    ? "text-amber-500"
                    : ""
                }
              >
                {post.description.length}/{DESCRIPTION_MAX}
              </span>
            </div>
            <textarea
              value={post.description}
              onChange={(e) =>
                setPost({ ...post, description: e.target.value })
              }
              onKeyDown={(e) => {
                // Tab từ mô tả vào thẳng nội dung, bỏ qua đường dẫn, loại bài
                // và tag: mấy thứ đó chỉnh một lần, còn đây là đường của mọi
                // lần viết. Editor chưa tải xong thì Tab đi như thường.
                if (
                  e.key !== "Tab" ||
                  e.shiftKey ||
                  e.altKey ||
                  e.ctrlKey ||
                  e.metaKey ||
                  isComposingKey(e.nativeEvent) ||
                  !editorHandleRef.current
                ) {
                  return;
                }
                e.preventDefault();
                editorHandleRef.current.focusStart();
              }}
              placeholder="Add a subtitle..."
              maxLength={DESCRIPTION_MAX}
              rows={1}
              className="block w-full text-lg text-muted-foreground bg-transparent border-none shadow-none outline-none resize-none leading-snug placeholder:text-muted-foreground/40 [field-sizing:content]"
            />
          </div>

          {/* Slug Preview */}
          {type === "guide" ? (
            <SlugField
              prefix={`/${seriesTag || "series"}/`}
              value={post.slug}
              placeholder="chapter-slug"
              onChange={(next) => {
                touchSlug();
                setPost({ ...post, slug: next });
              }}
            />
          ) : (
            /* Editable, and bound to the slug that actually gets saved. This
               used to recompute a preview from the title, which left out the
               random suffix the real slug carries — so it showed a URL the post
               was never going to have. */
            <SlugField
              prefix="/blog/"
              value={post.slug}
              placeholder="2026/09/09/ten-bai"
              onChange={(next) => {
                touchSlug();
                setPost({ ...post, slug: next });
              }}
            />
          )}

          {/* Type + Tags */}
          <div className="flex flex-wrap gap-4 sm:gap-6 items-start">
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">Type</label>
              <Select
                value={type}
                onValueChange={(v) => setType(v as PostType)}
              >
                <SelectTrigger className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="article">Article</SelectItem>
                  <SelectItem value="guide">Guide</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {type === "guide" && (
              <>
                <div className="flex flex-col gap-1.5">
                  <label className="text-sm font-medium">Series</label>
                  <Select
                    value={seriesTag}
                    onValueChange={(v) => {
                      setSeriesTag(v);
                      setGuideSection("");
                    }}
                  >
                    <SelectTrigger className="w-44">
                      <SelectValue placeholder="Chọn series" />
                    </SelectTrigger>
                    <SelectContent>
                      {GUIDE_SERIES.map((s) => (
                        <SelectItem key={s.tag} value={s.tag}>
                          {s.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-sm font-medium">Section</label>
                  <Select
                    value={guideSection}
                    onValueChange={setGuideSection}
                    disabled={!seriesTag}
                  >
                    <SelectTrigger className="w-44">
                      <SelectValue placeholder="Chọn section" />
                    </SelectTrigger>
                    <SelectContent>
                      {(
                        GUIDE_SERIES.find((s) => s.tag === seriesTag)
                          ?.sections ?? []
                      ).map((sec) => (
                        <SelectItem key={sec.key} value={sec.key}>
                          {sec.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-sm font-medium">Order</label>
                  <input
                    type="number"
                    step="0.5"
                    value={guideOrder}
                    onChange={(e) => setGuideOrder(e.target.value)}
                    placeholder="1"
                    className="h-9 w-20 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  />
                </div>
              </>
            )}
            <div className="flex flex-col gap-1.5 flex-1 min-w-[200px]">
              <label className="text-sm font-medium">
                Tags
                <span className="ml-2 font-normal text-xs text-muted-foreground">
                  cách nhau bằng dấu phẩy
                </span>
              </label>
              <input
                type="text"
                value={post.tags ?? ""}
                onChange={(e) => setPost({ ...post, tags: e.target.value })}
                placeholder="sưu tầm, ai, tech…"
                className="h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:ring-1 focus-visible:ring-ring placeholder:text-muted-foreground"
              />
              {post.tags && (
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {post.tags
                    .split(",")
                    .map((t) => t.trim())
                    .filter(Boolean)
                    .map((t) => (
                      <span
                        key={t}
                        className="font-mono text-[10px] uppercase tracking-wide text-muted-foreground/70 bg-muted/60 rounded px-1.5 py-0.5"
                      >
                        {t}
                      </span>
                    ))}
                </div>
              )}
            </div>
          </div>

          {/* WYSIWYG Editor */}
          <SimpleEditor
            content={post.content}
            onChange={(content) => setPost({ ...post, content })}
            stickyTop={isSplit ? "0px" : "100px"}
            handleRef={editorHandleRef}
            onUploadingChange={setUploading}
          />
          </div>
        </div>

        {/* tldraw panel — absolutely positioned and slid in with `transform`
            rather than animated by width. Animating width made tldraw re-measure
            its canvas every frame, and the fixed-width inner wrapper that worked
            around that was sized in `vw`, which counts the page scrollbar the
            `%` container doesn't — so the board ended up a few px wider than its
            clip and tldraw's right-hand panel got cut off. */}
        {panelMounted && (
          <div
            className={cn(
              "absolute inset-y-0 right-0 w-[45%] border-l bg-background transition-transform duration-300 ease-out motion-reduce:transition-none",
              panelOpen ? "translate-x-0" : "translate-x-full",
            )}
          >
            <Tldraw
              persistenceKey={`editor-${initialData?.id ?? "new"}`}
              colorScheme={resolvedTheme === "dark" ? "dark" : "light"}
            />
          </div>
        )}

        {/* TOC sidebar (only in normal mode, and only when kept on) */}
        {!isSplit && prefs.showToc && (
          <aside className="hidden lg:flex flex-col shrink-0 self-start sticky top-20 w-[220px] max-h-[calc(100vh-6rem)]">
            <h3 className="font-mono text-xs uppercase tracking-widest text-muted-foreground mb-3 shrink-0">
              Mục lục
            </h3>
            <FadedScroll className="flex-1 min-h-0 pr-2">
              <EditorToc content={post.content} />
            </FadedScroll>
          </aside>
        )}
      </div>
    </div>
  );
}
