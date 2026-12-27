"use client";

/**
 * Ô mã của bài HTML: CodeMirror, không tô màu cú pháp, không ngắt dòng. Chữ
 * giữ nguyên như đã gõ hay dán, riêng ngắt dòng thành LF một khi đã sửa.
 */

import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import { search, searchKeymap } from "@codemirror/search";
import { EditorState } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  keymap,
  lineNumbers,
  placeholder,
  WidgetType,
} from "@codemirror/view";
import {
  useCallback,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from "react";
import { fillPlace, holdPlace, pendingImages } from "./code-box-images";
import { imageFilesFrom } from "@/lib/image-files";

export type HtmlCodeBoxHandle = { insertImages: (files: File[]) => void };

type Upload = (file: File) => Promise<string | null>;

class PendingWidget extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const mark = document.createElement("span");
    mark.className = "cm-image-pending";
    mark.setAttribute("role", "img");
    mark.setAttribute("aria-label", "Đang tải ảnh lên");
    mark.textContent = "⏳";
    return mark;
  }
}

const pendingMark = Decoration.widget({ widget: new PendingWidget(), side: -1 });

// Chỉ dùng token màu của trang, nên đổi theme sáng tối không cần dựng lại ô.
const theme = EditorView.theme({
  "&": {
    height: "100%",
    color: "hsl(var(--foreground))",
    backgroundColor: "hsl(var(--background))",
    fontSize: "13px",
  },
  // Viền khi có con trỏ là một lớp phủ: cột số dòng và bảng tìm kiếm của
  // CodeMirror có nền đặc và z-index (200, 300), che mất outline của ô.
  "&.cm-focused": { outline: "none" },
  "&.cm-focused::after": {
    content: '""',
    position: "absolute",
    inset: "0",
    border: "1px solid hsl(var(--ring))",
    pointerEvents: "none",
    zIndex: "301",
  },
  ".cm-scroller": {
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    lineHeight: "22px",
  },
  ".cm-content": {
    padding: "16px 0",
    caretColor: "hsl(var(--foreground))",
  },
  ".cm-gutters": {
    backgroundColor: "hsl(var(--background))",
    color: "hsl(var(--muted-foreground))",
    border: "none",
    paddingLeft: "8px",
  },
  ".cm-placeholder": { color: "hsl(var(--muted-foreground))" },
  ".cm-panels": {
    backgroundColor: "hsl(var(--background))",
    color: "hsl(var(--foreground))",
  },
  ".cm-panels-bottom": { borderTop: "1px solid hsl(var(--border))" },
  ".cm-textfield, .cm-button": {
    backgroundColor: "hsl(var(--background))",
    backgroundImage: "none",
    color: "inherit",
    border: "1px solid hsl(var(--border))",
  },
  ".cm-searchMatch": { backgroundColor: "hsl(var(--primary) / 0.25)" },
  ".cm-searchMatch-selected": { backgroundColor: "hsl(var(--primary) / 0.5)" },
});

/** Chữ của bảng tìm kiếm có sẵn trong CodeMirror. */
const phrases = EditorState.phrases.of({
  Find: "Tìm",
  Replace: "Thay bằng",
  next: "tiếp",
  previous: "trước",
  all: "tất cả",
  "match case": "phân biệt hoa thường",
  regexp: "biểu thức chính quy",
  "by word": "nguyên từ",
  replace: "thay",
  "replace all": "thay tất cả",
  close: "đóng",
  "Go to line": "Tới dòng",
  go: "tới",
  "current match": "kết quả hiện tại",
  "on line": "ở dòng",
  "replaced match on line $": "đã thay kết quả ở dòng $",
  "replaced $ matches": "đã thay $ kết quả",
});

export function HtmlCodeBox({
  value,
  onChange,
  upload,
  handleRef,
}: {
  value: string;
  onChange: (value: string) => void;
  upload: Upload;
  handleRef?: React.Ref<HtmlCodeBoxHandle>;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const create = useRef<((doc: string) => EditorState) | null>(null);
  // Giá trị gần nhất đã nhận hoặc đã phát ra. `value` khác nó là do bên ngoài
  // đổi. So với nó chứ không với chữ trong ô, vì ô đã đổi CRLF thành LF.
  const known = useRef(value);
  const callbacks = useRef({ onChange, upload });
  const hintId = useId();

  useLayoutEffect(() => {
    callbacks.current = { onChange, upload };
  });

  const insert = useCallback((files: File[], at?: number) => {
    const editor = view.current;
    if (!editor || files.length === 0) return;
    const id = {};
    if (at !== undefined) editor.dispatch({ selection: { anchor: at } });
    editor.dispatch(holdPlace(editor.state, id));
    editor.focus();
    void Promise.all(
      files.map(async (file) => {
        try {
          return await callbacks.current.upload(file);
        } catch {
          return null;
        }
      }),
    ).then((urls) => {
      if (view.current !== editor) return;
      editor.dispatch(fillPlace(editor.state, id, urls));
    });
  }, []);

  useImperativeHandle(handleRef, () => ({ insertImages: insert }), [insert]);

  useLayoutEffect(() => {
    create.current = (doc) =>
      EditorState.create({
        doc,
        extensions: [
          lineNumbers(),
          history(),
          search(),
          keymap.of([
            indentWithTab,
            ...searchKeymap,
            ...historyKeymap,
            ...defaultKeymap,
          ]),
          phrases,
          placeholder("Dán cả trang HTML vào đây, hoặc bắt đầu gõ."),
          EditorView.contentAttributes.of({
            "aria-label": "Mã HTML",
            "aria-describedby": hintId,
          }),
          pendingImages,
          EditorView.decorations.compute([pendingImages], (state) =>
            Decoration.set(
              state.field(pendingImages).map((p) => pendingMark.range(p.pos)),
              true,
            ),
          ),
          EditorView.domEventHandlers({
            paste(event) {
              const images = imageFilesFrom(event.clipboardData);
              if (images.length === 0) return false;
              event.preventDefault();
              insert(images);
              return true;
            },
          }),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged) return;
            known.current = update.state.doc.toString();
            callbacks.current.onChange(known.current);
          }),
          theme,
        ],
      });

    const editor = new EditorView({
      state: create.current(known.current),
      parent: host.current!,
    });
    view.current = editor;

    // Bắt ở pha capture trên cả ô: thả lên cột số dòng cũng phải tải ảnh, nếu
    // không trình duyệt mở file đó và rời trang soạn. Và phải chạy trước
    // CodeMirror, vốn chèn nội dung file được thả vào chữ.
    const dragOver = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      const images = imageFilesFrom(event.dataTransfer);
      if (images.length === 0) return;
      event.preventDefault();
      event.stopPropagation();
      insert(
        images,
        editor.posAtCoords({ x: event.clientX, y: event.clientY }, false),
      );
    };
    editor.dom.addEventListener("dragover", dragOver, true);
    editor.dom.addEventListener("drop", drop, true);

    return () => {
      view.current = null;
      editor.destroy();
    };
  }, [hintId, insert]);

  // State mới chứ không phải một thay đổi: hoàn tác không quay về bài trước,
  // ảnh đang tải cho bài trước bị bỏ, và `onChange` không chạy.
  // Layout effect: chạy ngay trong lần commit, không để một phím gõ chen vào
  // giữa rồi bị `value` cũ ghi đè.
  useLayoutEffect(() => {
    if (value === known.current) return;
    known.current = value;
    view.current?.setState(create.current!(value));
  }, [value]);

  return (
    <div className="h-full min-h-0 overflow-hidden">
      <div ref={host} className="h-full" />
      <p id={hintId} className="sr-only">
        Tab để thụt dòng. Nhấn Esc rồi Tab để ra khỏi ô mã.
      </p>
    </div>
  );
}
