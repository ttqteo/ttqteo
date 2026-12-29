// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, isAdmin } = vi.hoisted(() => ({
  rpc: vi.fn(),
  isAdmin: vi.fn<() => Promise<boolean>>(),
}));
vi.mock("@/lib/supabase-public", () => ({ supabasePublic: { rpc } }));
vi.mock("@/lib/supabase-server", () => ({ isAdmin }));

import { POST } from "@/app/api/views/route";

const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36";

const post = (body: unknown, userAgent = CHROME) =>
  POST(
    new NextRequest("https://ttqteo.dev/api/views", {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": userAgent },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: true, error: null });
  isAdmin.mockReset().mockResolvedValue(false);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("POST /api/views", () => {
  it("adds a view of the post", async () => {
    const res = await post({ slug: "java-oop", source: "search" });
    expect(res.status).toBe(204);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("record_post_view", {
      post_slug: "java-oop",
      view_source: "search",
    });
  });

  it("takes a source it does not know as other", async () => {
    await post({ slug: "java-oop", source: "<b>" });
    expect(rpc).toHaveBeenCalledWith("record_post_view", { post_slug: "java-oop", view_source: "other" });
  });

  it("does not count the admin, a bot or a visit in development", async () => {
    isAdmin.mockResolvedValueOnce(true);
    expect((await post({ slug: "java-oop", source: "direct" })).status).toBe(204);
    const bot = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
    expect((await post({ slug: "java-oop", source: "direct" }, bot)).status).toBe(204);
    vi.stubEnv("NODE_ENV", "development");
    expect((await post({ slug: "java-oop", source: "direct" })).status).toBe(204);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses a body with no usable slug", async () => {
    for (const body of ["not json", "null", {}, { slug: "" }, { slug: 5 }, { slug: "a".repeat(301) }]) {
      expect((await post(body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers the reader the same and leaves a line in the log when nothing was counted", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ data: null, error: { message: "no function" } });
    expect((await post({ slug: "java-oop", source: "direct" })).status).toBe(204);
    expect(error.mock.calls[0].join(" ")).toContain("no function");
    rpc.mockResolvedValueOnce({ data: false, error: null });
    expect((await post({ slug: "gone", source: "direct" })).status).toBe(204);
    expect(warn.mock.calls[0].join(" ")).toContain("gone");
  });
});
