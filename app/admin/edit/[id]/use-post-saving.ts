"use client";

import {
  clearEditorDraft,
  draftDiffersFrom,
  draftIsFromVersion,
  readEditorDraft,
  saveEditorDraft,
  type EditorDraft,
  type EditorDraftBody,
} from "@/lib/editor-draft";
import { isSaveShortcut } from "@/lib/editor-keys";
import { navigationTarget } from "@/lib/nav-guard";
import { createPostSaver } from "@/lib/post-saver";
import { clearWriterResume, setWriterResume } from "@/lib/resume-storage";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { toast } from "sonner";

/**
 * What the tab edits in place. Whether the post is published is held apart, in
 * `published`: it changes only when a button save lands, and autosave never
 * sends it.
 */
export type PostFields = {
  title: string;
  slug: string;
  description: string;
  content: string;
  tags?: string;
};

/** How long the editor sits still before a draft is written. */
const AUTOSAVE_MS = 5000;

/** Said when a save or a reload would replace the page while an upload is running. */
const UPLOADING_MESSAGE = "Ảnh đang tải lên. Đợi tải xong rồi lưu.";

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

export type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

export type SaveAction = "save" | "save-draft" | "publish" | "unpublish";

type SaveOptions = {
  // Where to go once the save lands, for the "save and leave" path. Replaces
  // the usual stay-in-the-editor routing rather than running after it.
  leaveTo?: string;
  // Stay in the editor after a draft save instead of landing in preview.
  stayInWrite?: boolean;
};

type UsePostSavingOptions<T extends PostFields> = {
  /** The id of the post the page loaded, or null for a new one. */
  postId: string | null;
  isNew: boolean;
  /** The `updated_at` of the loaded post, as the string the database sent. */
  version: string | null;
  initialPublished: boolean;
  /** The text on screen. Its first value is taken as what the server holds. */
  post: T;
  setPost: Dispatch<SetStateAction<T>>;
  /**
   * The body of a save, without `is_published` and the version. Memoize it: a
   * new one restarts the autosave wait.
   */
  buildPayload: () => Record<string, unknown>;
  /** The "Save Draft" button landed. Not called for autosave or Ctrl+S. */
  onDraftSaved?: () => void;
  /** Local draft slot of a post with no id yet; today's slot when left out. */
  newDraftSlot?: string;
  /**
   * A reason not to send the text on screen, or null. `publish` is null for an
   * autosave. The autosave one is asked on every render, so keep it cheap.
   */
  refuse?: (publish: boolean | null) => string | null;
  /**
   * An image is on its way into the text. Its tag is lost if the page is
   * replaced before it lands, and it counts as unsaved work for the leave guards.
   */
  uploading?: boolean;
};

export type PostSaving = ReturnType<typeof usePostSaving>;

/**
 * Everything between the text on screen and the server, for a writing page:
 * autosave, the local draft and the offer to restore it, the 409 state, the
 * version, the button saves, delete, Ctrl+S, the leave guards and the "đang
 * viết" pointer. `editor-chrome.tsx` draws what it returns.
 */
export function usePostSaving<T extends PostFields>({
  postId,
  isNew,
  version,
  initialPublished,
  post,
  setPost,
  buildPayload,
  onDraftSaved,
  newDraftSlot,
  refuse,
  uploading = false,
}: UsePostSavingOptions<T>) {
  const router = useRouter();
  // Where the local draft of this tab lives.
  const draftSlot = postId ?? newDraftSlot ?? null;

  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  // The published state the server holds, as far as this tab knows. It starts
  // from the page and then follows only the button saves that landed: after
  // Publish on a draft the tab acts as it does for a live post, so a later
  // autosave cannot run as if the post were still a draft.
  const [published, setPublished] = useState(initialPublished);

  // Every save of this tab goes through one saver, which holds the version and
  // takes a new one only from a good answer. Built once: new props carrying a
  // newer version (a `router.refresh()`) must not change what is sent while
  // the text on screen is still the old one.
  const [saver] = useState(() => createPostSaver({ postId, version }));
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

  const [saveState, setSaveState] = useState<SaveState>("idle");

  // What the server is known to hold. Autosave compares against this so simply
  // opening a post — or a slug the editor regenerated on its own — never counts
  // as an edit worth writing.
  const [initialBody] = useState(() => bodyOf(post));
  const baselineRef = useRef<EditorDraftBody>(initialBody);

  // The text on screen right now. A save that lands runs in the closure of the
  // render that started it, where `post` is the text it sent, so to see whether
  // the author typed while the request was in flight it reads this instead.
  // Kept in a layout effect, which a render commits before any answer is handled.
  const currentBodyRef = useRef<EditorDraftBody>(initialBody);
  // `uploading` is read the same way: an upload can start during a save.
  const uploadingRef = useRef(uploading);
  useLayoutEffect(() => {
    currentBodyRef.current = bodyOf(post);
    uploadingRef.current = uploading;
  });

  // The id of a post that this tab has created, while the move to its address
  // waits for an upload: the move mounts a new editor, and the image would have
  // nowhere to go.
  const [heldMove, setHeldMove] = useState<string | null>(null);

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

  // Why autosave may not send what is on screen, if there is such a reason. A
  // value rather than a call inside the effect, so that the effect also runs
  // again when the reason goes away with no change of text.
  const autosaveRefusal = refuse?.(null) ?? null;

  useEffect(() => {
    loadingActionRef.current = loadingAction;
  }, [loadingAction]);

  // An unsaved draft found on mount, offered back through the banner.
  // Held in state rather than left in storage so autosave can keep overwriting
  // the stored copy while the offer stands — whatever is typed next still has
  // to survive a reload.
  const [recoverable, setRecoverable] = useState<EditorDraft | null>(null);
  // The draft was written on another version than the one this tab loaded, so
  // the text on the server is newer than the draft.
  const [serverNewer, setServerNewer] = useState(false);
  useEffect(() => {
    const stored = readEditorDraft(draftSlot);
    if (stored && draftDiffersFrom(stored, baselineRef.current)) {
      setRecoverable(stored);
      setServerNewer(!draftIsFromVersion(stored, saver.version));
    }
  }, [draftSlot, saver]);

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
    clearEditorDraft(draftSlot);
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
      clearEditorDraft(draftSlot);
      if (!draftDiffersFrom({ ...current, savedAt: 0 }, sent)) {
        setDirtyVsServer(false);
        return;
      }
      // Under the id the saver holds: a post this save created has one, and the
      // page that replaces this one reads its draft by it. Written on the
      // version from the answer, which is what the newer text sits on.
      saveEditorDraft(saver.postId ?? draftSlot, current, Date.now(), saver.version);
      setDirtyVsServer(true);
      setTurn((n) => n + 1);
    },
    [draftSlot, saver],
  );

  // The move that an upload held back, once no upload and no save is running.
  // The image, and what was typed meanwhile, go into the local draft of the
  // post's id, where the page that opens finds them and offers them.
  useEffect(() => {
    if (heldMove === null || uploading || loadingAction) return;
    // Not at once: the upload ends just before its tag goes into the text.
    const timer = window.setTimeout(() => {
      // A draft written when the post was created may be older than a save since.
      clearEditorDraft(heldMove);
      afterGoodSave(baselineRef.current);
      setHeldMove(null);
      router.replace(`/admin/edit/${heldMove}`);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [heldMove, uploading, loadingAction, afterGoodSave, router]);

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
      saveEditorDraft(draftSlot, body, Date.now(), draftVersion());
      setSaveState("error");
      return;
    }

    setSaveState("dirty");
    const payload = buildPayload();

    const autosave = async () => {
      // A save that landed since this was scheduled may already hold this text.
      if (!draftDiffersFrom({ ...body, savedAt: 0 }, baselineRef.current)) return;

      // The text is the author's whether or not it can go to the server now.
      saveEditorDraft(draftSlot, body, Date.now(), draftVersion());

      if (loadingActionRef.current) {
        // A manual save is running and must not be raced. The effect runs again
        // when it ends, and this autosave is due then.
        autosaveDueRef.current = true;
        return;
      }

      if (autosaveRefusal) {
        // The text stays in the local draft written above, and the status says
        // why it goes no further.
        setSaveState("error");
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
    draftSlot,
    isNew,
    autosaveRefusal,
    buildPayload,
    afterGoodSave,
    turn,
  ]);

  // Whether leaving now would lose something.
  const unsafeToLeave = dirtyVsServer || uploading;

  // Leaving with the server behind, or an upload running. Two mechanisms, because a page can be left
  // two different ways and only one of them is ours to handle.
  //
  // A reload, a closed tab or a typed URL tears the document down, and the only
  // thing a page may do about that is `beforeunload`. The browser then shows its
  // own generic prompt — the wording is fixed and cannot be replaced with a
  // dialog of ours, by design, so that pages cannot fake a system message.
  useEffect(() => {
    if (!unsafeToLeave) return;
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
  }, [unsafeToLeave]);

  // In-app navigation never unloads the document, so `beforeunload` is silent
  // for it and the App Router exposes no navigation event to hook. Catching the
  // click before the router sees it is what is left — and it means the back
  // arrow, the admin nav and any other in-app link all go through one guard.
  useEffect(() => {
    if (!unsafeToLeave) return;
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
  }, [unsafeToLeave]);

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
    const started = !!(post.title.trim() || post.content.trim());

    if (isNew || !postId) {
      if (started) clearWriterResume();
      return;
    }

    const t = window.setTimeout(() => {
      setWriterResume({
        postId,
        title: post.title,
        route: `/admin/edit/${postId}`,
        updatedAt: Date.now(),
      });
    }, 2000);
    return () => window.clearTimeout(t);
  }, [isNew, postId, post.title, post.description, post.content]);

  const deletePost = async () => {
    setLoadingAction("delete");
    try {
      const res = await fetch(`/api/posts/${postId}`, {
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
  const save = async (
    publish: boolean,
    action: SaveAction,
    { leaveTo, stayInWrite = false }: SaveOptions = {},
  ) => {
    const refusal = refuse?.(publish);
    if (refusal) {
      toast.error(refusal);
      return;
    }
    // A first save and a "save and leave" replace the page, and with it the
    // editor the upload would put its tag into.
    if (uploading && (saver.postId === null || leaveTo)) {
      toast.error(UPLOADING_MESSAGE);
      return;
    }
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
        if (action === "save-draft" && !stayInWrite) onDraftSaved?.();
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
          // subsequent saves use PUT, but keep the user in the editor. An upload
          // that started during this save holds the move back.
          if (uploadingRef.current) setHeldMove(result.post.id);
          else router.replace(`/admin/edit/${result.post.id}`);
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
    save(published, published ? "save" : "save-draft", options);

  // The reload button of the conflict notice. The typed text is already in the
  // local draft, and the restore banner offers it again once the page is back.
  const reloadAfterConflict = () => {
    // The draft holds the text and not an image that is still on its way.
    if (uploading) {
      toast.error(UPLOADING_MESSAGE);
      return;
    }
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

  // The ways out of the leave dialog, which is open while `pendingHref` is set.
  const stay = () => setPendingHref(null);
  const leaveWithoutSaving = () => {
    const href = pendingHref;
    setPendingHref(null);
    // The author goes elsewhere, so a move that waits for an upload is off.
    setHeldMove(null);
    if (href) router.push(href);
  };
  const saveAndLeave = () => {
    const href = pendingHref;
    if (!href) return;
    void saveInPlace({ leaveTo: href });
  };

  return {
    isNew,
    saveState,
    lastSaved,
    loadingAction,
    published,
    conflict,
    /** Restored text of another version is waiting for a press of a save button. */
    held: held !== null,
    /** Why the unsaved text on screen is not being sent, or null. */
    refused: dirtyVsServer ? autosaveRefusal : null,
    recoverable,
    serverNewer,
    restoreDraft,
    discardDraft,
    reloadAfterConflict,
    save,
    deletePost,
    pendingHref,
    stay,
    leaveWithoutSaving,
    saveAndLeave,
  };
}
