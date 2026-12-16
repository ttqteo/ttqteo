"use client";

import { FadedScroll } from "@/components/faded-scroll";
// Chỉ lấy kiểu: import giá trị sẽ kéo TipTap về chunk của trang, thứ `dynamic`
// bên dưới tách ra có chủ đích.
import type { SimpleEditorHandle } from "@/components/simple-editor";
import { GUIDE_SERIES, hasTag } from "@/lib/guides";
import {
  clearEditorDraft,
  draftDiffersFrom,
  draftIsFromVersion,
  readEditorDraft,
  saveEditorDraft,
  type EditorDraft,
  type EditorDraftBody,
} from "@/lib/editor-draft";
import { createPostSaver } from "@/lib/post-saver";
import {
  DEFAULT_EDITOR_PREFS,
  readEditorPrefs,
  writeEditorPrefs,
  type EditorAlign,
  type EditorPrefs,
  type EditorWidth,
} from "@/lib/editor-prefs";
import { isComposingKey, isSaveShortcut } from "@/lib/editor-keys";
import { editorTitle } from "@/lib/editor-title";
import { navigationTarget } from "@/lib/nav-guard";
import { clearWriterResume, setWriterResume } from "@/lib/resume-storage";
import { cn } from "@/lib/utils";
import { EditorToc } from "./editor-toc";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
  ArrowLeftIcon,
  ArrowUpIcon,
  CheckIcon,
  EllipsisIcon,
  EyeIcon,
  FileCodeIcon,
  FileTextIcon,
  Loader2Icon,
  LogOutIcon,
  PencilIcon,
  PenLineIcon,
  RotateCcwIcon,
  SaveIcon,
  SendIcon,
  Settings2Icon,
  TrashIcon,
} from "lucide-react";
import "tldraw/tldraw.css";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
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

const TITLE_MAX = 160;
const DESCRIPTION_MAX = 320;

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

/**
 * What the tab edits in place. Whether the post is published is held apart, in
 * `published`: it changes only when a button save lands, and autosave never
 * sends it.
 */
type PostFields = Pick<PostData, "title" | "slug" | "description" | "content" | "tags">;

/** How long the editor sits still before a draft is written. */
const AUTOSAVE_MS = 5000;

const WIDTH_CLASS: Record<EditorWidth, string> = {
  narrow: "max-w-[720px]",
  wide: "max-w-[1080px]",
};

const ALIGN_CLASS: Record<EditorAlign, string> = {
  center: "mx-auto",
  left: "mr-auto",
};

/** The text of the post the way the local draft and the baseline hold it. */
function bodyOf(post: PostFields): EditorDraftBody {
  return {
    title: post.title,
    description: post.description,
    content: post.content,
    tags: post.tags ?? "",
    slug: post.slug,
  };
}

type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

type SaveOptions = {
  // Where to go once the save lands, for the "save and leave" path. Replaces
  // the usual stay-in-the-editor routing rather than running after it.
  leaveTo?: string;
  // Stay in the editor after a draft save instead of landing in preview.
  stayInWrite?: boolean;
};

function removeVietnameseTones(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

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
  const router = useRouter();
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
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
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
  // The published state the server holds, as far as this tab knows. It starts
  // from the page and then follows only the button saves that landed: after
  // Publish on a draft the tab acts as it does for a live post, so a later
  // autosave cannot run as if the post were still a draft.
  const [published, setPublished] = useState(initialData?.is_published ?? false);

  // Every save of this tab goes through one saver, which holds the version and
  // takes a new one only from a good answer. Built once: new props carrying a
  // newer version (a `router.refresh()`) must not change what is sent while
  // the text on screen is still the old one.
  const [saver] = useState(() =>
    createPostSaver({
      postId: initialData?.id ?? null,
      version: initialData?.updated_at ?? null,
    }),
  );
  // Set after a 409: the post has another version than this tab's, so nothing
  // more goes to the server from here until the page is reloaded.
  const [conflict, setConflict] = useState(false);
  // Set after a draft written on another version was restored: the text is the
  // author's, but no autosave may send it. `version` is the one the text was
  // written on, which later local drafts keep, so a reload still knows.
  const [held, setHeld] = useState<{ version: string | null } | null>(null);
  // The reload button of the conflict notice sets this: the text is in the
  // local draft, so the browser's leave prompt would protect nothing.
  const skipLeavePromptRef = useRef(false);

  const postId = initialData?.id ?? null;
  const [saveState, setSaveState] = useState<SaveState>("idle");
  // A slug the author typed is theirs; auto-generation backs off after that.
  const slugTouched = useRef(false);

  // Preview renders through the same PostBody the public page uses, so what is
  // on screen here is what a reader gets rather than an approximation of it.
  // Deliberately not persisted: preview is somewhere you visit and come back
  // from, and reopening a post into it would hide the editor for no reason.
  const [mode, setMode] = useState<"write" | "preview">("write");

  // What the server is known to hold. Autosave compares against this so simply
  // opening a post — or a slug the editor regenerated on its own — never counts
  // as an edit worth writing.
  const baselineRef = useRef<EditorDraftBody>({
    title: initialData?.title || "",
    description: initialData?.description || "",
    content: initialData?.content || "",
    tags: initialData?.tags || "",
    slug: initialData?.slug || "",
  });

  // The text on screen right now. A save that lands runs in the closure of the
  // render that started it, where `post` is the text it sent, so to see whether
  // the author typed while the request was in flight it reads this instead.
  // Kept in a layout effect, which a render commits before any answer is handled.
  const currentBodyRef = useRef<EditorDraftBody>(bodyOf(post));
  useLayoutEffect(() => {
    currentBodyRef.current = bodyOf(post);
  });

  // A manual save in flight must not be raced by the autosave timer.
  const loadingActionRef = useRef<string | null>(null);
  // Set when an autosave timer ran out during a manual save and had to give way.
  // The autosave effect then runs again once that save ends, with no wait: the
  // idle time it was waiting for is already over.
  const autosaveDueRef = useRef(false);
  // Bumped to run the autosave effect again with no change of text: after a save
  // landed while newer text was waiting, and after a manual save that an
  // autosave timer ran into.
  const [turn, setTurn] = useState(0);

  // Whether the *server* is behind. Distinct from `saveState`: a published post
  // autosaves to localStorage only, so it can read "đã lưu" and still be unsaved
  // as far as anything outside this browser is concerned. This is what the exit
  // guards below key off.
  const [dirtyVsServer, setDirtyVsServer] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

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

  useEffect(() => {
    loadingActionRef.current = loadingAction;
  }, [loadingAction]);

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

  // An unsaved draft found on mount, offered back through the banner below.
  // Held in state rather than left in storage so autosave can keep overwriting
  // the stored copy while the offer stands — whatever is typed next still has
  // to survive a reload.
  const [recoverable, setRecoverable] = useState<EditorDraft | null>(null);
  // The draft was written on another version than the one this tab loaded, so
  // the text on the server is newer than the draft.
  const [serverNewer, setServerNewer] = useState(false);
  useEffect(() => {
    const stored = readEditorDraft(postId);
    if (stored && draftDiffersFrom(stored, baselineRef.current)) {
      setRecoverable(stored);
      setServerNewer(!draftIsFromVersion(stored, saver.version));
    }
  }, [postId, saver]);

  const restoreDraft = () => {
    if (!recoverable) return;
    setPost((prev) => ({
      ...prev,
      title: recoverable.title,
      description: recoverable.description,
      content: recoverable.content,
      tags: recoverable.tags,
      slug: recoverable.slug || prev.slug,
    }));
    // Text from another version may be older than what is on the server, so
    // nothing of it is sent until the author presses a save button.
    if (serverNewer) setHeld({ version: recoverable.updatedAt ?? null });
    setRecoverable(null);
  };

  const discardDraft = () => {
    clearEditorDraft(postId);
    setRecoverable(null);
  };

  // A good save landed, for the buttons and for autosave: `sent` is the text of
  // the request, and it is now what the server holds.
  //
  // The author may have typed while the request was in flight. That text is on
  // neither the server nor, until now, in the local draft, so the leave guards
  // stay on and the draft is set to it, and the autosave effect runs again so
  // the text gets its turn: sent for a post that autosaves to the server,
  // written to the draft for one that does not. With nothing typed, the guards
  // go off and the draft is cleared, as the server now has everything.
  const afterGoodSave = useCallback(
    (sent: EditorDraftBody) => {
      baselineRef.current = sent;
      const current = currentBodyRef.current;
      clearEditorDraft(postId);
      if (!draftDiffersFrom({ ...current, savedAt: 0 }, sent)) {
        setDirtyVsServer(false);
        return;
      }
      // Under the id the saver holds: a post this save created has one, and the
      // page that replaces this one reads its draft by it. Written on the
      // version from the answer, which is what the newer text sits on.
      saveEditorDraft(saver.postId ?? postId, current, Date.now(), saver.version);
      setDirtyVsServer(true);
      setTurn((n) => n + 1);
    },
    [postId, saver],
  );

  // Autosave. The local snapshot is the part that survives a reload and is
  // written for every post; the server write is deliberately narrower. A post
  // that is already published is never saved without pressing the button — a
  // stray keystroke must not edit what readers are looking at — and a post with
  // no id yet is left alone so half-typed thoughts do not create rows. The
  // same holds for text restored from a draft of another version, until a save
  // button is pressed, and for every post after a 409.
  useEffect(() => {
    // An autosave owed from a manual save that was running: consumed here, and
    // set again if the timer below has to give way once more.
    const due = autosaveDueRef.current;
    autosaveDueRef.current = false;

    const body: EditorDraftBody = {
      title: post.title,
      description: post.description,
      content: post.content,
      tags: post.tags ?? "",
      slug: post.slug,
    };
    const differs = draftDiffersFrom({ ...body, savedAt: 0 }, baselineRef.current);
    setDirtyVsServer(differs);
    if (!differs) return;

    // The version the text in the local draft is written on: the one of this
    // tab, or, for restored text, the one the restored draft came from, so that
    // a reload still sees that the server text is newer.
    // Read when the draft is written, not now: a save may land in between.
    const draftVersion = () => (held ? held.version : saver.version);

    if (conflict) {
      // The server has another version than this tab. Nothing is sent, and the
      // text goes to the local draft on every change with no wait: it is all
      // that holds it, and there is nothing to batch.
      saveEditorDraft(postId, body, Date.now(), draftVersion());
      setSaveState("error");
      return;
    }

    setSaveState("dirty");
    const payload = buildPayload();

    const autosave = async () => {
      // A save that landed since this was scheduled may already hold this text.
      if (!draftDiffersFrom({ ...body, savedAt: 0 }, baselineRef.current)) return;

      // The text is the author's whether or not it can go to the server now.
      saveEditorDraft(postId, body, Date.now(), draftVersion());

      if (loadingActionRef.current) {
        // A manual save is running and must not be raced. The effect runs again
        // when it ends, and this autosave is due then.
        autosaveDueRef.current = true;
        return;
      }

      if (isNew || !postId || published || held) {
        setLastSaved(new Date());
        // Held text is not saved on the server, and the status says so.
        setSaveState(held ? "dirty" : "saved");
        return;
      }

      setSaveState("saving");
      const result = await saver.save(payload);
      if (result.ok) {
        // The baseline is the text that was sent. Text typed since is handled
        // there: it keeps the guards on and gets its turn.
        afterGoodSave(body);
        setLastSaved(new Date());
        setSaveState("saved");
      } else if (result.conflict) {
        // The text stays in the local draft written above; the effect runs again
        // with `conflict` set and keeps it up to date.
        setConflict(true);
        setSaveState("error");
      } else {
        // Keep the local snapshot: a failed autosave is exactly when it matters.
        setSaveState("error");
      }
    };

    if (due) {
      // Owed since a manual save was running, which has ended: the idle time was
      // already waited, so it goes now and not after another wait.
      void autosave();
      return;
    }
    const timer = window.setTimeout(autosave, AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [
    post.title,
    post.description,
    post.content,
    post.tags,
    post.slug,
    published,
    conflict,
    held,
    saver,
    postId,
    isNew,
    buildPayload,
    afterGoodSave,
    turn,
  ]);

  // Leaving with the server behind. Two mechanisms, because a page can be left
  // two different ways and only one of them is ours to handle.
  //
  // A reload, a closed tab or a typed URL tears the document down, and the only
  // thing a page may do about that is `beforeunload`. The browser then shows its
  // own generic prompt — the wording is fixed and cannot be replaced with a
  // dialog of ours, by design, so that pages cannot fake a system message.
  useEffect(() => {
    if (!dirtyVsServer) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      // The reload button of the conflict notice: the text is in the local
      // draft, so there is nothing for the browser's prompt to protect.
      if (skipLeavePromptRef.current) return;
      event.preventDefault();
      // Older browsers need returnValue set before they show the prompt.
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirtyVsServer]);

  // In-app navigation never unloads the document, so `beforeunload` is silent
  // for it and the App Router exposes no navigation event to hook. Catching the
  // click before the router sees it is what is left — and it means the back
  // arrow, the admin nav and any other in-app link all go through one guard.
  useEffect(() => {
    if (!dirtyVsServer) return;
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!anchor) return;
      const href = navigationTarget(
        anchor as HTMLAnchorElement,
        window.location.href,
        event,
      );
      if (!href) return;
      event.preventDefault();
      setPendingHref(href);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [dirtyVsServer]);

  // The "đang viết" offer should point at the most recent thing being written,
  // which is what the debounce below keeps true for a saved post.
  //
  // A new post is the case that used to go wrong. It has no id, so nothing here
  // ran, and the offer went on naming whatever post came before it — starting
  // something new left a prompt telling you to go back to the last one. There
  // is nothing to point at until the post is saved, so the pointer is dropped
  // instead; the unsaved draft is held locally and offered back by the recovery
  // banner when you return to the editor.
  useEffect(() => {
    const id = initialData?.id;
    const started = !!(post.title.trim() || post.content.trim());

    if (isNew || !id) {
      if (started) clearWriterResume();
      return;
    }

    const t = window.setTimeout(() => {
      setWriterResume({
        postId: id,
        title: post.title,
        route: `/admin/edit/${id}`,
        updatedAt: Date.now(),
      });
    }, 2000);
    return () => window.clearTimeout(t);
  }, [isNew, initialData?.id, post.title, post.description, post.content]);

  // Auto-generate slug from title with date prefix (year/month/day/name).
  // Stops for good once the slug has been edited by hand: a title tweak after
  // that would otherwise silently throw the chosen URL away.
  useEffect(() => {
    if (slugTouched.current) return;
    if (isNew && post.title) {
      const now = new Date();
      const year = now.getFullYear();
      const month = String(now.getMonth() + 1).padStart(2, "0");
      const day = String(now.getDate()).padStart(2, "0");
      const name = removeVietnameseTones(post.title)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      // Add random suffix to avoid duplicates
      const suffix = Math.random().toString(36).substring(2, 6);
      // Guide chapters live at /<series>/<slug>: keep the slug flat and clean,
      // the editable input below handles collisions manually.
      const slug =
        type === "guide" ? name : `${year}/${month}/${day}/${name}-${suffix}`;
      setPost((prev) => ({ ...prev, slug }));
    }
  }, [post.title, isNew, type]);

  const handleDelete = async () => {
    setLoadingAction("delete");
    try {
      const res = await fetch(`/api/posts/${initialData?.id}`, {
        method: "DELETE",
      });

      if (res.ok) {
        clearWriterResume();
        toast.success("Post moved to trash");
        router.push("/admin");
        router.refresh();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(
          err.error || err.message || `Failed to delete (${res.status})`,
        );
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to delete");
    } finally {
      setLoadingAction(null);
    }
  };

  // Lưu bằng nút. Bài vừa tạo từ chính trang này thì `saver` giữ id của nó:
  // `isNew` còn là true tới khi router.replace bên dưới xong, và một lần lưu lọt
  // vào khoảng đó (Ctrl+S bấm hai lần là chuyện thường) phải là PUT, không tạo
  // bài thêm lần nữa.
  const handleSave = async (
    publish: boolean,
    action: string,
    { leaveTo, stayInWrite = false }: SaveOptions = {},
  ) => {
    // Set here and not only by the effect that follows `loadingAction`: an
    // autosave timer that runs out between this and the next render has to see
    // that a save is running, or it would neither wait nor be owed.
    loadingActionRef.current = action;
    setLoadingAction(action);
    try {
      const result = await saver.save({ ...buildPayload(), is_published: publish });

      if (result.ok) {
        // `post` is the text this save sent. What was typed since is on screen
        // and not in it: afterGoodSave tells the two apart.
        afterGoodSave(bodyOf(post));
        setRecoverable(null);
        // A press of a save button is the author's say: it ends the wait of
        // restored text, and the tab now holds the state it just saved.
        setHeld(null);
        setPublished(publish);
        setSaveState("saved");
        // Saving a draft is usually the moment you want to see how it reads,
        // so it lands in preview. Only for the explicit button: autosave fires
        // every few seconds and Ctrl+S gets pressed mid-sentence out of habit,
        // and either would yank the editor away.
        if (action === "save-draft" && !stayInWrite) setMode("preview");
        if (publish) clearWriterResume();
        toast.success(publish ? "Post published" : "Draft saved");
        if (leaveTo) {
          setPendingHref(null);
          setLastSaved(new Date());
          router.push(leaveTo);
          return;
        }
        if (result.created) {
          // After creating a new post we want the URL to match the new id so
          // subsequent saves use PUT, but keep the user in the editor.
          router.replace(`/admin/edit/${result.post.id}`);
        } else if (!isNew) {
          // Refresh server data (drafts list, lastSaved etc.) without leaving.
          // Not while the replace above is still landing: that brings fresh
          // data of its own.
          router.refresh();
        }
        setLastSaved(new Date());
      } else {
        if (result.conflict) {
          // The post changed elsewhere. The dialog of "save and leave" closes
          // and the tab stays on the page, where the notice says why.
          setConflict(true);
          setSaveState("error");
          setPendingHref(null);
        }
        toast.error(result.message);
      }
    } catch (e) {
      // `saver.save` reports its failures as results. This is what is left: the
      // routing after a good save.
      toast.error(e instanceof Error ? e.message : "Failed to save");
    } finally {
      loadingActionRef.current = null;
      setLoadingAction(null);
      // An autosave timer ran out while this save was running and gave way:
      // run the effect again, and it sends what is still unsaved at once.
      if (autosaveDueRef.current) setTurn((n) => n + 1);
    }
  };

  // The header's plain save, whichever of the two it is right now. A published
  // post saves as published: routing it through the draft path would quietly
  // unpublish it.
  const saveInPlace = (options?: SaveOptions) =>
    handleSave(published, published ? "save" : "save-draft", options);

  // The reload button of the conflict notice. The typed text is already in the
  // local draft, and the restore banner offers it again once the page is back.
  const reloadAfterConflict = () => {
    skipLeavePromptRef.current = true;
    window.location.reload();
  };

  // Ctrl/Cmd+S. Listener chỉ gắn một lần, còn `saveInPlace` mới ở mỗi lần
  // render và mang theo bài đang soạn, nên đi qua ref.
  const saveShortcutRef = useRef<() => void>(() => {});
  useEffect(() => {
    saveShortcutRef.current = () => {
      // Nút lưu đang tắt thì phím này cũng vậy.
      if (loadingActionRef.current) return;
      void saveInPlace({ stayInWrite: true });
    };
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isSaveShortcut(event)) return;
      // Chặn cả lúc đang lưu dở: hộp "Lưu trang" của trình duyệt không bao giờ
      // là ý của phím này ở đây.
      event.preventDefault();
      if (event.repeat) return;
      saveShortcutRef.current();
    };
    // Pha capture, để phím tới đây trước khi thứ đang giữ tiêu điểm (editor,
    // bảng vẽ) kịp nhận hay chặn nó.
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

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

  // One string for both the visible label and the title attribute, so the dot
  // still explains itself on a phone where the label is hidden.
  const saveStatusClock =
    saveState === "saved" && lastSaved
      ? lastSaved.toLocaleTimeString("vi-VN", {
          hour: "2-digit",
          minute: "2-digit",
        })
      : "";

  // Two states have a sentence of their own, which the header also shows in
  // short: the post changed elsewhere, and restored text waiting for a press of
  // a save button. In both the text is only in this browser.
  const saveStatusNote = conflict
    ? "đã đổi ở nơi khác"
    : held
      ? "chờ bấm Lưu"
      : "";

  const saveStatusLabel = conflict
    ? "bài đã được sửa ở nơi khác nên không lưu lên server nữa, bản đang gõ được giữ trong máy"
    : held
      ? "chờ bạn bấm nút lưu: bản khôi phục mới chỉ nằm trong máy, chưa gửi lên server"
      : saveState === "saving"
        ? "đang lưu…"
        : saveState === "dirty"
          ? "chưa lưu"
          : saveState === "error"
            ? "lưu server lỗi, đã giữ bản nháp trong máy"
            : `${isNew || published ? "nháp trong máy" : "đã lưu"}${
                lastSaved ? ` ${lastSaved.toLocaleTimeString("vi-VN")}` : ""
              }`;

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
      <div
        className={`${isSplit ? "flex-shrink-0" : "sticky top-[36px]"} bg-background/95 backdrop-blur border-b z-[55]`}
      >
        <div
          className={cn(
            "px-4 py-3 flex items-center justify-between",
            isSplit ? "w-full" : "w-full",
          )}
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Button variant="ghost" size="icon" asChild className="shrink-0">
              <Link href="/admin">
                <ArrowLeftIcon className="w-5 h-5" />
              </Link>
            </Button>
            {/* Autosave status. Published posts autosave locally only, so the
                label says where the copy actually went. */}
            {/* The dot stays at every width; only its label folds away. On a
                phone the header also has to hold delete, save and publish, and
                the error text in particular is long enough to push them off. */}
            {saveState !== "idle" && (
              <div
                className="flex shrink-0 items-center gap-1.5 font-mono text-xs text-muted-foreground"
                title={saveStatusLabel}
              >
                {saveState === "saving" ? (
                  <Loader2Icon className="w-3 h-3 animate-spin" />
                ) : (
                  <span
                    className={cn(
                      "w-2 h-2 rounded-full",
                      saveState === "dirty"
                        ? "bg-amber-500"
                        : saveState === "error"
                          ? "bg-destructive"
                          : "bg-green-500",
                    )}
                  />
                )}
                {/* Only the time, and only once there is one. The words are
                    in the title: the dot's colour already says which of the
                    four states this is, so spelling it out again cost header
                    width the post title needed. */}
                {saveStatusClock && (
                  <span className="hidden md:inline tabular-nums">
                    {saveStatusClock}
                  </span>
                )}
                {/* The exception: these two say in a few words why the dot is
                    not green, since nothing else on the header does. */}
                {saveStatusNote && (
                  <span className="hidden md:inline">{saveStatusNote}</span>
                )}
              </div>
            )}

            {/* Flows at the end of the left group rather than being centred in
                the header. Centring meant reserving a fixed gutter each side,
                and the write/preview toggle pushed the right-hand buttons past
                it, so the title ran underneath them. Last in the group also
                keeps the save status still while the title fades in. */}
            <span
              className={cn(
                "hidden min-w-0 truncate font-serif text-sm font-semibold transition-opacity duration-200 motion-reduce:transition-none md:block",
                titleInHeader && post.title ? "opacity-100" : "opacity-0",
              )}
            >
              {post.title}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Write / preview. The labels collapse to icons on narrow screens,
                where this has to share the header with delete, save and
                publish. */}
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

            {/* Việc ít làm, gom sau một nút: copy bài và xoá bài. Trên điện
                thoại header này còn phải chứa xem trước, lưu và đăng.
                `modal={false}` để menu đang đóng và dialog xoá đang mở không
                giành focus với nhau. */}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  aria-label="Thao tác khác"
                  title="Thao tác khác"
                >
                  {loadingAction === "delete" ? (
                    <Loader2Icon className="w-4 h-4 animate-spin" />
                  ) : (
                    <EllipsisIcon className="w-4 h-4" />
                  )}
                </Button>
              </DropdownMenuTrigger>
              {/* z-50 mặc định của menu nằm dưới header dính (z-[55]). */}
              <DropdownMenuContent align="end" className="z-[70] w-52">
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
                {!isNew && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      disabled={!!loadingAction}
                      onSelect={() => setConfirmDelete(true)}
                      className="text-destructive focus:text-destructive"
                    >
                      <TrashIcon className="w-4 h-4 mr-2" />
                      Chuyển vào thùng rác
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Mở từ mục cuối của menu trên, nên không có trigger riêng. */}
            <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Move to trash?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This post will be moved to the trash. You can restore it
                    later.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={handleDelete}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    Move to Trash
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>

            {published ? (
              <>
                <Button
                  variant="outline"
                  className="px-2.5 lg:px-4"
                  onClick={() => handleSave(false, "unpublish")}
                  disabled={!!loadingAction}
                >
                  {loadingAction === "unpublish" ? (
                    <Loader2Icon className="w-4 h-4 animate-spin lg:mr-2" />
                  ) : (
                    <LogOutIcon className="w-4 h-4 lg:mr-2" />
                  )}
                  <span className="hidden lg:inline">Unpublish</span>
                </Button>

                <Button
                  className="px-2.5 lg:px-4"
                  onClick={() => handleSave(true, "save")}
                  disabled={!!loadingAction}
                >
                  {loadingAction === "save" ? (
                    <Loader2Icon className="w-4 h-4 animate-spin lg:mr-2" />
                  ) : (
                    <SaveIcon className="w-4 h-4 lg:mr-2" />
                  )}
                  <span className="hidden lg:inline">Save</span>
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="outline"
                  className="px-2.5 lg:px-4"
                  onClick={() => handleSave(false, "save-draft")}
                  disabled={!!loadingAction}
                >
                  {loadingAction === "save-draft" ? (
                    <Loader2Icon className="w-4 h-4 animate-spin lg:mr-2" />
                  ) : (
                    <SaveIcon className="w-4 h-4 lg:mr-2" />
                  )}
                  <span className="hidden lg:inline">Save Draft</span>
                </Button>

                <Button
                  className="bg-pink-500 hover:bg-pink-600 text-white px-2.5 lg:px-4"
                  onClick={() => handleSave(true, "publish")}
                  disabled={!!loadingAction}
                >
                  {loadingAction === "publish" ? (
                    <Loader2Icon className="w-4 h-4 animate-spin lg:mr-2" />
                  ) : (
                    <SendIcon className="w-4 h-4 lg:mr-2" />
                  )}
                  <span className="hidden lg:inline">Publish</span>
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Leaving with the server behind, for in-app navigation. A reload or a
          closed tab cannot reach this dialog and gets the browser's own prompt. */}
      <AlertDialog
        open={pendingHref !== null}
        onOpenChange={(open) => {
          if (!open) setPendingHref(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Rời khỏi trang?</AlertDialogTitle>
            <AlertDialogDescription>
              {published
                ? "Bài đã đăng, nên thay đổi mới chỉ nằm trong máy chứ chưa lên server."
                : "Có thay đổi chưa lưu lên server."}{" "}
              Bản nháp trong máy vẫn được giữ và sẽ được mời khôi phục khi bạn mở
              lại bài này.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!loadingAction}>Ở lại</AlertDialogCancel>
            <Button
              type="button"
              variant="outline"
              disabled={!!loadingAction}
              onClick={() => {
                const href = pendingHref;
                setPendingHref(null);
                if (href) router.push(href);
              }}
            >
              Thoát không lưu
            </Button>
            <AlertDialogAction
              disabled={!!loadingAction}
              onClick={(event) => {
                // Hold the dialog open while the request runs: a failed save
                // must leave the author here, not silently on another page.
                event.preventDefault();
                const href = pendingHref;
                if (!href) return;
                void saveInPlace({ leaveTo: href });
              }}
            >
              {loadingAction ? (
                <Loader2Icon className="w-4 h-4 animate-spin mr-2" />
              ) : null}
              {published ? "Lưu rồi thoát" : "Lưu nháp rồi thoát"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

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
          {/* The post changed elsewhere. In the place of the recovery banner:
              what the author typed is in the local draft, and the banner offers
              it once the page is reloaded. */}
          {conflict ? (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm"
            >
              <span className="flex-1 min-w-[200px]">
                Bài viết đã được sửa ở nơi khác (bởi Claude hoặc ở tab khác), nên
                tab này không lưu lên server nữa. Phần bạn đang gõ được giữ trong
                máy, và sẽ được mời khôi phục sau khi tải lại.
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={reloadAfterConflict}
              >
                <RotateCcwIcon className="w-3.5 h-3.5 mr-1.5" />
                Tải lại trang
              </Button>
            </div>
          ) : (
            /* Unsaved-draft recovery */
            recoverable && (
              <div className="flex flex-wrap items-center gap-3 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
                <span className="flex-1 min-w-[200px]">
                  {serverNewer && (
                    <>
                      <strong>Bản trên server mới hơn bản nháp này.</strong>{" "}
                    </>
                  )}
                  Có bản nháp chưa lưu từ{" "}
                  <span className="font-mono">
                    {new Date(recoverable.savedAt).toLocaleString("vi-VN")}
                  </span>
                  .
                  {serverNewer &&
                    " Khôi phục xong, bản nháp chỉ nằm trong máy cho tới khi bạn bấm nút lưu."}
                </span>
                <Button type="button" size="sm" variant="outline" onClick={restoreDraft}>
                  <RotateCcwIcon className="w-3.5 h-3.5 mr-1.5" />
                  Khôi phục
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={discardDraft}>
                  Bỏ qua
                </Button>
              </div>
            )
          )}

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
                slugTouched.current = true;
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
                slugTouched.current = true;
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
