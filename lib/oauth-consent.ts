// What the Allow page (app/oauth/consent) and its Server Action share. It lives
// here because a "use server" file may export only async functions, and the
// page and the form need the same id check and the same texts.

/**
 * Letters, digits, `_` and `-` only. auth-js puts the id into the request path
 * without encoding it, so a `/`, a `?` or a `..` in it would change which
 * endpoint the call goes to. The length bound only keeps the address short.
 */
const AUTHORIZATION_ID = /^[A-Za-z0-9_-]{1,256}$/;

export function isAuthorizationId(value: unknown): value is string {
  return typeof value === "string" && AUTHORIZATION_ID.test(value);
}

/** The Allow page for one request: where the Google login comes back to. */
export function consentPath(authorizationId: string): string {
  return `/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`;
}

/** Why the page or the action stopped, and so which text the visitor reads. */
export type ConsentRefusal =
  | "request"
  | "logged-out"
  | "not-admin"
  | "unavailable"
  | "bad-redirect";

export const CONSENT_MESSAGES: Record<ConsentRefusal, string> = {
  request:
    "Yêu cầu này không dùng được: thiếu, sai, đã hết hạn hoặc đã được dùng rồi. Quay lại ứng dụng và đăng nhập lại.",
  "logged-out": "Phiên đăng nhập đã hết. Tải lại trang để đăng nhập.",
  "not-admin": "Tài khoản này không có quyền cho phép ứng dụng nào vào ttqteo.",
  unavailable: "Chưa kết nối được với máy chủ đăng nhập. Thử lại sau một lúc.",
  "bad-redirect":
    "Địa chỉ mà ứng dụng muốn quay về không phải http hay https, nên đã dừng lại.",
};

/**
 * Which refusal an error from the OAuth endpoints means. A request that the
 * server rejects (unknown, expired, used, not this user's) is the visitor's to
 * redo; an error from the server's side or a lost connection is worth a retry.
 */
export function refusalForAuthError(error: {
  name?: string;
  status?: number;
}): ConsentRefusal {
  if (error.name === "AuthSessionMissingError" || error.status === 401) return "logged-out";
  const status = error.status;
  if (error.name === "AuthRetryableFetchError" || typeof status !== "number") {
    return "unavailable";
  }
  return status >= 400 && status < 500 ? "request" : "unavailable";
}
