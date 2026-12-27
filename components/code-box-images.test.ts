import { history, undo } from "@codemirror/commands";
import { EditorState, type TransactionSpec } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { fillPlace, holdPlace, pendingImages } from "./code-box-images";

const A = "https://cdn.dev/a.png";
const B = "https://cdn.dev/b.png";
const tag = (src: string) => `<img src="${src}" alt="">`;

/** Trạng thái với con trỏ ở `|`. */
function open(marked: string) {
  const at = marked.indexOf("|");
  let state = EditorState.create({
    doc: marked.replace("|", ""),
    selection: { anchor: at },
    extensions: [history(), pendingImages],
  });
  const run = (spec: TransactionSpec) => {
    state = state.update(spec).state;
  };
  return {
    run,
    get state() {
      return state;
    },
    get text() {
      return state.doc.toString();
    },
    type(from: number, insert: string) {
      run({
        changes: { from, insert },
        selection: { anchor: from + insert.length },
        userEvent: "input.type",
      });
    },
    hold(id: object) {
      run(holdPlace(state, id));
    },
    fill(id: object, urls: (string | null)[]) {
      run(fillPlace(state, id, urls));
    },
    undo() {
      undo({
        state,
        dispatch: (tr) => {
          state = tr.state;
        },
      });
    },
  };
}

describe("ảnh đang tải trong ô mã", () => {
  it("lúc đang tải chữ không đổi", () => {
    const box = open("ab|cd");
    box.hold({});
    expect(box.text).toBe("abcd");
  });

  it("thẻ vào đúng chỗ dán, con trỏ ở sau thẻ nếu chưa dời đi", () => {
    const box = open("ab|cd");
    const id = {};
    box.hold(id);
    box.fill(id, [A]);
    expect(box.text).toBe(`ab${tag(A)}cd`);
    expect(box.state.selection.main.head).toBe(2 + tag(A).length);
  });

  it("gõ trước và sau chỗ đó: thẻ vẫn vào chỗ đã dán, con trỏ ở yên", () => {
    const box = open("one |two");
    const id = {};
    box.hold(id);
    box.type(0, "zero ");
    box.type(box.text.length, " three");
    box.fill(id, [A]);
    expect(box.text).toBe(`zero one ${tag(A)}two three`);
    expect(box.state.selection.main.head).toBe(box.text.length);
  });

  it("gõ ngay tại chỗ dán: thẻ đứng trước chữ vừa gõ", () => {
    const box = open("ab|");
    const id = {};
    box.hold(id);
    box.type(2, "cd");
    box.fill(id, [A]);
    expect(box.text).toBe(`ab${tag(A)}cd`);
    expect(box.state.selection.main.head).toBe(box.text.length);
  });

  it("một lần hoàn tác bỏ đúng thẻ, không kèm chữ gõ trước hay sau", () => {
    const box = open("|");
    box.type(0, "ab");
    const id = {};
    box.hold(id);
    box.fill(id, [A]);
    box.undo();
    expect(box.text).toBe("ab");
  });

  it("chữ gõ ngay sau khi thẻ vào không bị hoàn tác chung với thẻ", () => {
    const box = open("ab|");
    const id = {};
    box.hold(id);
    box.fill(id, [A]);
    box.type(box.text.length, "c");
    box.undo();
    expect(box.text).toBe(`ab${tag(A)}`);
  });

  it("nhiều ảnh: đúng thứ tự, mỗi thẻ một dòng, ảnh lỗi bỏ qua", () => {
    const box = open("|");
    const id = {};
    box.hold(id);
    box.fill(id, [A, null, B]);
    expect(box.text).toBe(`${tag(A)}\n${tag(B)}`);
  });

  it("tải lỗi: không đổi gì, không thêm bước hoàn tác", () => {
    const box = open("|");
    box.type(0, "ab");
    const id = {};
    box.hold(id);
    box.fill(id, [null]);
    expect(box.text).toBe("ab");
    expect(box.state.field(pendingImages)).toEqual([]);
    box.undo();
    expect(box.text).toBe("");
  });

  it.each(["trước", "sau"])("hai lần dán cùng chỗ, lần %s xong trước: vẫn đúng thứ tự dán", (which) => {
    const box = open("x|y");
    const first = {};
    const second = {};
    box.hold(first);
    box.hold(second);
    const fills = [
      () => box.fill(first, [A]),
      () => box.fill(second, [B]),
    ];
    if (which === "sau") fills.reverse();
    fills.forEach((fill) => fill());
    expect(box.text).toBe(`x${tag(A)}${tag(B)}y`);
  });

  it("đoạn chứa chỗ dán bị xoá trong lúc tải: không chèn", () => {
    const box = open("ab|cd");
    const id = {};
    box.hold(id);
    box.run({ changes: { from: 0, to: 4, insert: "new" } });
    box.fill(id, [A]);
    expect(box.text).toBe("new");
  });
});
