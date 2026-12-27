/**
 * Ảnh đang tải lên trong ô mã. Chỗ của nó là một mốc trong state, không phải
 * chữ: nội dung bài không đổi cho tới khi có URL thật, nên lần lưu nào chạy
 * giữa chừng cũng không ghi một địa chỉ chưa tồn tại. Mốc dời theo mọi thay
 * đổi, nên gõ tiếp chỗ khác không làm thẻ rơi sai chỗ.
 */

import { isolateHistory } from "@codemirror/commands";
import {
  MapMode,
  StateEffect,
  StateField,
  type EditorState,
  type TransactionSpec,
} from "@codemirror/state";

export type PendingImage = { id: object; pos: number };

const held = StateEffect.define<PendingImage>();
const released = StateEffect.define<object>();

export const pendingImages = StateField.define<readonly PendingImage[]>({
  create: () => [],
  update(places, tr) {
    let next = places;
    if (tr.docChanged) {
      // Thẻ của một lần dán vừa vào: lần dán sau nó tại cùng chỗ phải đứng
      // sau thẻ đó, để thứ tự ảnh là thứ tự dán dù ảnh nào tải xong trước.
      const filled = tr.effects.find((effect) => effect.is(released));
      const at = filled ? places.findIndex((p) => p.id === filled.value) : -1;
      next = places.flatMap((place, i) => {
        // -1: chữ gõ ngay tại chỗ dán nằm sau thẻ. TrackDel: cả đoạn quanh
        // chỗ dán bị xoá thì người viết đã bỏ chỗ đó.
        const assoc = at >= 0 && i > at && place.pos === places[at].pos ? 1 : -1;
        const pos = tr.changes.mapPos(place.pos, assoc, MapMode.TrackDel);
        return pos === null ? [] : [{ id: place.id, pos }];
      });
    }
    for (const effect of tr.effects) {
      if (effect.is(held)) next = [...next, effect.value];
      else if (effect.is(released)) {
        next = next.filter((place) => place.id !== effect.value);
      }
    }
    return next;
  },
});

/** Giữ chỗ ở con trỏ cho một lần tải ảnh. */
export function holdPlace(state: EditorState, id: object): TransactionSpec {
  return { effects: held.of({ id, pos: state.selection.main.head }) };
}

/**
 * Tải xong: thẻ của các ảnh vào chỗ đã giữ, mỗi ảnh một dòng, ảnh lỗi (`null`)
 * bỏ qua. Thẻ là một bước hoàn tác riêng.
 */
export function fillPlace(
  state: EditorState,
  id: object,
  urls: readonly (string | null)[],
): TransactionSpec {
  const effects = released.of(id);
  const place = state.field(pendingImages).find((p) => p.id === id);
  const insert = urls
    .flatMap((url) => (url ? [`<img src="${url}" alt="">`] : []))
    .join("\n");
  if (!place || !insert) return { effects };

  const caret = state.selection.main;
  // Con trỏ còn đứng đúng chỗ dán thì đi theo ra sau thẻ, như dán chữ.
  const follow = caret.empty && caret.head === place.pos;
  return {
    changes: { from: place.pos, insert },
    selection: follow ? { anchor: place.pos + insert.length } : undefined,
    scrollIntoView: follow,
    effects,
    annotations: isolateHistory.of("full"),
    userEvent: "input.image",
  };
}
