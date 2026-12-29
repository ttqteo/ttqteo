// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase-public", () => ({ supabasePublic: { rpc } }));

import { POST } from "@/app/api/likes/route";

const ID = "0b9f3c1e-6a55-4c1b-9d0e-2f6a7b8c9d10";

const post = (body: unknown) =>
  POST(
    new NextRequest("https://ttqteo.dev/api/likes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: true, error: null });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("POST /api/likes", () => {
  it("adds a like, and takes it back", async () => {
    for (const liked of [true, false]) {
      expect((await post({ slug: "java-oop", id: ID, liked })).status).toBe(204);
      expect(rpc).toHaveBeenLastCalledWith("set_post_like", { post_slug: "java-oop", like_id: ID, liked });
    }
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("stores nothing in development, which runs on the real database", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect((await post({ slug: "java-oop", id: ID, liked: true })).status).toBe(204);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses a body it cannot use", async () => {
    const good = { slug: "java-oop", id: ID, liked: true };
    const bad = [
      "not json",
      "null",
      {},
      { ...good, slug: "" },
      { ...good, slug: "a".repeat(301) },
      { ...good, id: "1" },
      { ...good, id: `${ID}0` },
      { ...good, id: 7 },
      { ...good, liked: "yes" },
    ];
    for (const body of bad) expect((await post(body)).status, JSON.stringify(body)).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("tells the browser when the like was not saved, and leaves a line in the log", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ data: null, error: { message: "no function" } });
    expect((await post({ slug: "java-oop", id: ID, liked: true })).status).toBe(502);
    expect(error.mock.calls[0].join(" ")).toContain("no function");
    rpc.mockResolvedValueOnce({ data: false, error: null });
    expect((await post({ slug: "gone", id: ID, liked: true })).status).toBe(404);
    expect(warn.mock.calls[0].join(" ")).toContain("gone");
  });
});
