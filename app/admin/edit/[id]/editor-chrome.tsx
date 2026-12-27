"use client";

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
import { cn } from "@/lib/utils";
import {
  ArrowLeftIcon,
  EllipsisIcon,
  Loader2Icon,
  LogOutIcon,
  RotateCcwIcon,
  SaveIcon,
  SendIcon,
  TrashIcon,
} from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import type { PostSaving } from "./use-post-saving";

/** The longest title and description, on every writing page. */
export const TITLE_MAX = 160;
export const DESCRIPTION_MAX = 320;

/** The dot of the save status, its short note and the sentence in its tooltip. */
function SaveStatus({ saving }: { saving: PostSaving }) {
  const { saveState, lastSaved, conflict, held, refused, isNew, published } = saving;

  // One string for both the visible label and the title attribute, so the dot
  // still explains itself on a phone where the label is hidden.
  const saveStatusClock =
    saveState === "saved" && lastSaved
      ? lastSaved.toLocaleTimeString("vi-VN", {
          hour: "2-digit",
          minute: "2-digit",
        })
      : "";

  // Three states have a sentence of their own, which the header also shows in
  // short: the post changed elsewhere, a reason not to send the text, and
  // restored text waiting for a press of a save button. In all of them the text
  // is only in this browser.
  const saveStatusNote = conflict
    ? "đã đổi ở nơi khác"
    : (refused ?? (held ? "chờ bấm Lưu" : ""));

  const saveStatusLabel = conflict
    ? "bài đã được sửa ở nơi khác nên không lưu lên server nữa, bản đang gõ được giữ trong máy"
    : refused
      ? refused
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

  if (saveState === "idle") return null;

  return (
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
        <span className="hidden md:inline tabular-nums">{saveStatusClock}</span>
      )}
      {/* The exception: these say in a few words why the dot is
          not green, since nothing else on the header does. */}
      {saveStatusNote && <span className="hidden md:inline">{saveStatusNote}</span>}
    </div>
  );
}

/**
 * The header of a writing page: back, save status, the more actions menu with
 * delete (and its dialog), and the save and publish buttons.
 */
export function EditorHeader({
  saving,
  title,
  beforeMenu,
  menuItems,
  className,
}: {
  saving: PostSaving;
  /** Sits after the save status, at the end of the left group. */
  title?: ReactNode;
  /** Sits before the more actions button. */
  beforeMenu?: ReactNode;
  /** The page's own `DropdownMenuItem`s, above delete. */
  menuItems?: ReactNode;
  className?: string;
}) {
  const { isNew, published, loadingAction, save, deletePost } = saving;
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <div className={cn("bg-background/95 backdrop-blur border-b z-[55]", className)}>
      <div className="px-4 py-3 flex items-center justify-between w-full">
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
          <SaveStatus saving={saving} />
          {title}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {beforeMenu}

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
              {menuItems}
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
                  onClick={deletePost}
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
                onClick={() => save(false, "unpublish")}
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
                onClick={() => save(true, "save")}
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
                onClick={() => save(false, "save-draft")}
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
                onClick={() => save(true, "publish")}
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
  );
}

/** The conflict notice, or else the offer to restore an unsaved draft. */
export function SaveNotices({ saving }: { saving: PostSaving }) {
  const { conflict, recoverable, serverNewer, reloadAfterConflict, restoreDraft, discardDraft } =
    saving;

  // The post changed elsewhere. In the place of the recovery banner:
  // what the author typed is in the local draft, and the banner offers
  // it once the page is reloaded.
  if (conflict) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center gap-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm"
      >
        <span className="flex-1 min-w-[200px]">
          Bài viết đã được sửa ở nơi khác (bởi Claude hoặc ở tab khác), nên
          tab này không lưu lên server nữa. Phần bạn đang gõ được giữ trong
          máy, và sẽ được mời khôi phục sau khi tải lại.
        </span>
        <Button type="button" size="sm" variant="outline" onClick={reloadAfterConflict}>
          <RotateCcwIcon className="w-3.5 h-3.5 mr-1.5" />
          Tải lại trang
        </Button>
      </div>
    );
  }

  /* Unsaved-draft recovery */
  if (!recoverable) return null;
  return (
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
  );
}

/**
 * Leaving with the server behind, for in-app navigation. A reload or a closed
 * tab cannot reach this dialog and gets the browser's own prompt.
 */
export function LeaveDialog({ saving }: { saving: PostSaving }) {
  const { pendingHref, published, loadingAction, stay, leaveWithoutSaving, saveAndLeave } = saving;

  return (
    <AlertDialog
      open={pendingHref !== null}
      onOpenChange={(open) => {
        if (!open) stay();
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
            onClick={leaveWithoutSaving}
          >
            Thoát không lưu
          </Button>
          <AlertDialogAction
            disabled={!!loadingAction}
            onClick={(event) => {
              // Hold the dialog open while the request runs: a failed save
              // must leave the author here, not silently on another page.
              event.preventDefault();
              saveAndLeave();
            }}
          >
            {loadingAction ? <Loader2Icon className="w-4 h-4 animate-spin mr-2" /> : null}
            {published ? "Lưu rồi thoát" : "Lưu nháp rồi thoát"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function removeVietnameseTones(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

/**
 * Makes the slug of a new post from its title, with a date prefix
 * (year/month/day/name), until the slug is edited by hand. Call the returned
 * function on such an edit: a title tweak after it would otherwise silently
 * throw the chosen URL away.
 *
 * `flat` leaves out the date and the suffix, for a guide chapter.
 */
export function useSlugFromTitle<T extends { slug: string }>({
  title,
  isNew,
  flat = false,
  setPost,
}: {
  title: string;
  isNew: boolean;
  flat?: boolean;
  setPost: Dispatch<SetStateAction<T>>;
}): () => void {
  const slugTouched = useRef(false);

  useEffect(() => {
    if (slugTouched.current) return;
    if (isNew && title) {
      const now = new Date();
      const year = now.getFullYear();
      const month = String(now.getMonth() + 1).padStart(2, "0");
      const day = String(now.getDate()).padStart(2, "0");
      const name = removeVietnameseTones(title)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      // Add random suffix to avoid duplicates
      const suffix = Math.random().toString(36).substring(2, 6);
      // Guide chapters live at /<series>/<slug>: keep the slug flat and clean,
      // the editable input handles collisions manually.
      const slug = flat ? name : `${year}/${month}/${day}/${name}-${suffix}`;
      setPost((prev) => ({ ...prev, slug }));
    }
  }, [title, isNew, flat, setPost]);

  return useCallback(() => {
    slugTouched.current = true;
  }, []);
}
