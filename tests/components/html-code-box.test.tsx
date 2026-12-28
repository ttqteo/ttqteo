import { readFileSync } from "node:fs";
import { createRef } from "react";
import { undoDepth } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HtmlCodeBox, type HtmlCodeBoxHandle } from "@/components/html-code-box";

afterEach(cleanup);

const noUpload = async () => null;
const png = (name = "a.png") => new File(["x"], name, { type: "image/png" });

function mount(value: string, upload: (file: File) => Promise<string | null> = noUpload) {
  const onChange = vi.fn();
  const handleRef = createRef<HtmlCodeBoxHandle>();
  const box = (next: string) => (
    <HtmlCodeBox value={next} onChange={onChange} upload={upload} handleRef={handleRef} />
  );
  const view = render(box(value));
  const editor = EditorView.findFromDOM(
    view.container.querySelector<HTMLElement>(".cm-editor")!,
  )!;
  return {
    onChange,
    handleRef,
    editor,
    text: () => editor.state.doc.toString(),
    setValue: (next: string) => view.rerender(box(next)),
    type(insert: string, from = editor.state.doc.length) {
      act(() => {
        editor.dispatch({
          changes: { from, insert },
          selection: { anchor: from + insert.length },
          userEvent: "input.type",
        });
      });
    },
  };
}

function deferred() {
  let resolve!: (url: string | null) => void;
  const promise = new Promise<string | null>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const transfer = (files: File[]) => ({
  files,
  types: ["Files"],
  getData: () => "",
});

describe("HtmlCodeBox", () => {
  const RAW =
    "\t<p>a &amp; b</p>   \n  Tiếng Việt: " +
    "Việt".normalize("NFC") +
    " / " +
    "Việt".normalize("NFD") +
    "\n<p>no final newline</p>";

  it("tên là Mã HTML, và báo cách ra khỏi ô bằng bàn phím", () => {
    mount("");
    const box = screen.getByRole("textbox", { name: "Mã HTML" });
    expect(box).toHaveAccessibleDescription(/Esc rồi Tab/);
  });

  it("giữ nguyên từng ký tự", () => {
    const box = mount(RAW);
    expect(box.text()).toBe(RAW);
    box.type("!");
    expect(box.onChange).toHaveBeenLastCalledWith(`${RAW}!`);
  });

  it("mở bài có CRLF không gọi onChange, kể cả khi render lại", () => {
    const box = mount("a\r\nb\r\n");
    box.setValue("a\r\nb\r\n");
    expect(box.onChange).not.toHaveBeenCalled();
  });

  it("giá trị từ ngoài thay chữ mà không gọi onChange, và không hoàn tác ngược được", () => {
    const box = mount("cũ");
    box.setValue("mới");
    expect(box.text()).toBe("mới");
    expect(box.onChange).not.toHaveBeenCalled();
    expect(undoDepth(box.editor.state)).toBe(0);
  });

  it("giá trị vừa phát ra quay lại thì con trỏ ở yên", () => {
    const box = mount("ab");
    box.type("x", 1);
    box.setValue("axb");
    expect(box.editor.state.selection.main.head).toBe(2);
  });

  it("Tab thụt dòng", () => {
    const box = mount("a");
    fireEvent.keyDown(box.editor.contentDOM, { key: "Tab", code: "Tab", keyCode: 9 });
    expect(box.text()).toBe("  a");
  });

  it("nút ảnh: tải xong thẻ vào chỗ con trỏ, lúc đang tải chữ không đổi", async () => {
    const upload = deferred();
    const box = mount("ab", () => upload.promise);
    act(() => box.editor.dispatch({ selection: { anchor: 1 } }));
    act(() => box.handleRef.current!.insertImages([png()]));
    expect(box.text()).toBe("ab");
    expect(screen.getByRole("img", { name: "Đang tải ảnh lên" })).toBeInTheDocument();
    expect(box.onChange).not.toHaveBeenCalled();

    await act(async () => upload.resolve("https://cdn.dev/a.png"));
    const next = 'a<img src="https://cdn.dev/a.png" alt="">b';
    expect(box.text()).toBe(next);
    expect(box.onChange).toHaveBeenLastCalledWith(next);
    expect(screen.queryByRole("img", { name: "Đang tải ảnh lên" })).toBeNull();
  });

  it("upload ném lỗi: không đổi gì", async () => {
    const box = mount("ab", async () => {
      throw new Error("network");
    });
    await act(async () => box.handleRef.current!.insertImages([png()]));
    expect(box.text()).toBe("ab");
    expect(box.onChange).not.toHaveBeenCalled();
  });

  it("bài khác được nạp trong lúc tải: không chèn vào bài mới", async () => {
    const upload = deferred();
    const box = mount("ab", () => upload.promise);
    act(() => box.handleRef.current!.insertImages([png()]));
    box.setValue("khác");
    await act(async () => upload.resolve("https://cdn.dev/a.png"));
    expect(box.text()).toBe("khác");
  });

  it.each([
    ["dán", "paste", "clipboardData"],
    ["thả", "drop", "dataTransfer"],
  ])("%s file ảnh thì tải lên", async (_, type, field) => {
    const upload = vi.fn(async () => "https://cdn.dev/a.png");
    const box = mount("", upload);
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, field, { value: transfer([png()]) });
    await act(async () => {
      box.editor.contentDOM.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(box.text()).toBe('<img src="https://cdn.dev/a.png" alt="">');
  });

  it("không dính tới TipTap", () => {
    for (const file of [
      "components/html-code-box.tsx",
      "components/code-box-images.ts",
      "lib/image-files.ts",
    ]) {
      expect(readFileSync(file, "utf8")).not.toMatch(/tiptap|extensions\//i);
    }
  });
});
