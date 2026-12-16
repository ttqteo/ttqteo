import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Underline from "@tiptap/extension-underline";
import Image from "@tiptap/extension-image";
import { CodeBlockWithLanguage } from "./code-block-language";
import { LinkCard } from "./link-card";
import { Callout } from "./callout";
import { PrivateNote } from "./private-note";
import { EditorTable } from "./table";

/**
 * Những extension quyết định một bài có thể chứa gì: node, mark và cách chúng
 * ghi ra HTML. `SimpleEditor` dùng danh sách này rồi thêm các extension chỉ đổi
 * hành vi (dán ảnh, slash command, tự đóng ngoặc...). Test của bộ đổi
 * Markdown cũng mở HTML bằng đúng danh sách này, nên cấu hình chỉ có một bản.
 *
 * Thứ tự là một phần của hợp đồng: nó quyết định thứ tự mark lồng nhau khi
 * `getHTML()` ghi ra, và node nào được giữ khi hai node cùng giành một thẻ.
 */
export const postExtensions = [
  StarterKit.configure({
    heading: {
      levels: [1, 2, 3],
    },
    link: false,
    underline: false,
    // Replaced below by the same node plus a language picker.
    codeBlock: false,
  }),
  CodeBlockWithLanguage,
  Link.configure({
    openOnClick: false,
    autolink: true,
    HTMLAttributes: {
      class: "underline underline-offset-2 cursor-pointer",
      rel: "noopener noreferrer",
      target: "_blank",
    },
  }),
  Underline,
  Image.configure({
    HTMLAttributes: {
      class: "rounded-lg border my-4",
    },
  }),
  LinkCard,
  Callout,
  PrivateNote,
  EditorTable,
];
