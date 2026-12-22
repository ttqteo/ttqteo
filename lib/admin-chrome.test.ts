import { beforeEach, describe, expect, it } from "vitest";
import {
  ADMIN_CHROME_HEAD_SNIPPET,
  ADMIN_CHROME_KEY,
  hasAuthCookie,
  rememberAdmin,
} from "./admin-chrome";

const COOKIES = [
  "sb-ref-auth-token",
  "sb-ref-auth-token.0",
  "sb-ref-auth-token-code-verifier",
];

function setCookie(name: string) {
  document.cookie = `${name}=x; path=/`;
}

/** What <html> carries at first paint, before React runs. */
function paintsToolbar() {
  document.documentElement.classList.remove("is-admin");
  new Function(ADMIN_CHROME_HEAD_SNIPPET)();
  return document.documentElement.classList.contains("is-admin");
}

beforeEach(() => {
  for (const name of COOKIES) document.cookie = `${name}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  localStorage.clear();
});

describe("admin toolbar at first paint", () => {
  it.each(["sb-ref-auth-token", "sb-ref-auth-token.0"])(
    "shows for a confirmed admin with the %s cookie",
    (name) => {
      setCookie(name);
      rememberAdmin(true);
      expect(paintsToolbar()).toBe(true);
    },
  );

  it("stays hidden for a session never confirmed as the admin", () => {
    setCookie("sb-ref-auth-token");
    expect(paintsToolbar()).toBe(false);
  });

  it("stays hidden on the next load once the API has said no", () => {
    setCookie("sb-ref-auth-token");
    rememberAdmin(true);
    rememberAdmin(false);
    expect(localStorage.getItem(ADMIN_CHROME_KEY)).toBeNull();
    expect(paintsToolbar()).toBe(false);
  });

  it("does not take the leftover cookie of an unfinished login for a session", () => {
    setCookie("sb-ref-auth-token-code-verifier");
    rememberAdmin(true);
    expect(hasAuthCookie()).toBe(false);
    expect(paintsToolbar()).toBe(false);
  });

  it("stays hidden after logout, when the cookie is gone", () => {
    rememberAdmin(true);
    expect(paintsToolbar()).toBe(false);
  });
});
