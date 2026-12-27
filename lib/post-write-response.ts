import { NextResponse } from "next/server";
import { HTML_POST_MAX_BYTES, htmlPostBytes } from "@/lib/html-post";
import type { PostWrite } from "@/lib/post-store";

const MB = 1024 * 1024;

/**
 * The rules of an HTML post that `POST` and `PUT` of `/api/posts` share: the
 * answer for a body that breaks one, or `null`. A value that was not sent
 * breaks none. The caller knows whether the post is an HTML one.
 */
export function refusedHtmlPost(type: unknown, content: unknown): NextResponse | null {
  if (type === "guide") {
    return NextResponse.json(
      { error: "Bài HTML không làm chương của series được.", code: "html_guide" },
      { status: 400 },
    );
  }
  const bytes = typeof content === "string" ? htmlPostBytes(content) : 0;
  if (bytes <= HTML_POST_MAX_BYTES) return null;
  // Rounded up, so a page just over the limit does not read as equal to it.
  const size = (Math.ceil((bytes / MB) * 100) / 100).toFixed(2);
  return NextResponse.json(
    {
      error: `Trang HTML nặng ${size} MB, quá giới hạn ${HTML_POST_MAX_BYTES / MB} MB. Hãy tải ảnh lên bằng nút ảnh thay vì nhúng thẳng vào code.`,
      code: "too_large",
    },
    { status: 413 },
  );
}

/**
 * The answer of the post routes for a write that did not happen. `PUT`, `POST`
 * and `DELETE` of `/api/posts` all end here, so the same cause is the same
 * status and the same words whichever route met it. A route file may export
 * only its handlers, which is why this is not in one of them.
 *
 * Every body has `error`, which the editor and the post list show in a toast.
 */
export function failedWrite(
  result: Exclude<PostWrite, { status: "ok" }>,
  where: string,
): NextResponse {
  switch (result.status) {
    case "conflict":
      // A 409 always means "reload": the post has another version than this tab's.
      return NextResponse.json(
        {
          error: "Bài viết đã được sửa ở nơi khác. Hãy tải lại trang để lấy bản mới nhất.",
          code: "changed_elsewhere",
          updated_at: result.updatedAt,
        },
        { status: 409 },
      );
    case "not_found":
      return NextResponse.json({ error: "Không tìm thấy bài viết." }, { status: 404 });
    case "slug_taken":
      return NextResponse.json(
        { error: "Slug này đã có bài khác dùng. Hãy chọn slug khác.", code: "slug_taken" },
        { status: 400 },
      );
    case "refused":
      return NextResponse.json(
        { error: "Cơ sở dữ liệu từ chối việc ghi. Hãy đăng nhập lại bằng tài khoản admin." },
        { status: 403 },
      );
    case "error":
      console.error(`[${where}] supabase error:`, result.message);
      return NextResponse.json({ error: result.message }, { status: 500 });
  }
}
