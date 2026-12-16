import { describe, expect, it, vi } from "vitest";
import { createPostSaver } from "./post-saver";

type Call = { url: string; method: string; body: Record<string, unknown> };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** A fetch whose answers are handed out one at a time, with the calls it saw. */
function scriptedFetch(answers: Array<() => Promise<Response> | Response>) {
  const calls: Call[] = [];
  const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({
      url,
      method: init?.method ?? "GET",
      body: JSON.parse(String(init?.body ?? "{}")),
    });
    const next = answers.shift();
    if (!next) throw new Error("no answer left for this call");
    return next();
  });
  return { fetchImpl: fetchImpl as unknown as typeof fetch, calls };
}

const V1 = "2026-12-16T03:28:47.586552+00:00";
const V2 = "2026-12-16T03:30:00.123456+00:00";
const V3 = "2026-12-16T03:31:00.000001+00:00";

describe("createPostSaver", () => {
  it("sends the version it holds as expected_updated_at, and takes the next one from the response", async () => {
    const { fetchImpl, calls } = scriptedFetch([
      () => json(200, { id: "p1", updated_at: V2 }),
    ]);
    const saver = createPostSaver({ postId: "p1", version: V1 }, fetchImpl);

    const result = await saver.save({ title: "a" });

    expect(result).toMatchObject({ ok: true, created: false });
    expect(calls).toEqual([
      { url: "/api/posts/p1", method: "PUT", body: { title: "a", expected_updated_at: V1 } },
    ]);
    expect(saver.version).toBe(V2);
  });

  it("sends two saves started together one after the other, the second with the version the first returned", async () => {
    let releaseFirst: (res: Response) => void = () => {};
    const { fetchImpl, calls } = scriptedFetch([
      () => new Promise<Response>((resolve) => (releaseFirst = resolve)),
      () => json(200, { id: "p1", updated_at: V3 }),
    ]);
    const saver = createPostSaver({ postId: "p1", version: V1 }, fetchImpl);

    const first = saver.save({ title: "first" });
    const second = saver.save({ title: "second" });

    // Let the microtasks run: the second must not have gone out yet.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls).toHaveLength(1);

    releaseFirst(json(200, { id: "p1", updated_at: V2 }));
    const [a, b] = await Promise.all([first, second]);

    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    expect(calls.map((c) => c.body)).toEqual([
      { title: "first", expected_updated_at: V1 },
      { title: "second", expected_updated_at: V2 },
    ]);
    expect(saver.version).toBe(V3);
  });

  it("leaves the version as it was after a 409, and says it is a conflict", async () => {
    const { fetchImpl, calls } = scriptedFetch([
      () =>
        json(409, {
          error: "Bài viết đã được sửa ở nơi khác.",
          code: "changed_elsewhere",
          updated_at: V3,
        }),
      () => json(409, { error: "again", code: "changed_elsewhere", updated_at: V3 }),
    ]);
    const saver = createPostSaver({ postId: "p1", version: V1 }, fetchImpl);

    const result = await saver.save({ title: "a" });

    expect(result).toMatchObject({
      ok: false,
      conflict: true,
      code: "changed_elsewhere",
      message: "Bài viết đã được sửa ở nơi khác.",
    });
    // The row's own version in the 409 body is not taken: the tab still shows the old text.
    expect(saver.version).toBe(V1);

    await saver.save({ title: "b" });
    expect(calls[1].body.expected_updated_at).toBe(V1);
  });

  it("leaves the version as it was after a network error, and the next save still goes out", async () => {
    const { fetchImpl, calls } = scriptedFetch([
      () => {
        throw new TypeError("Failed to fetch");
      },
      () => json(200, { id: "p1", updated_at: V2 }),
    ]);
    const saver = createPostSaver({ postId: "p1", version: V1 }, fetchImpl);

    const failed = await saver.save({ title: "a" });
    expect(failed).toMatchObject({ ok: false, conflict: false, message: "Failed to fetch" });
    expect(saver.version).toBe(V1);

    const good = await saver.save({ title: "a" });
    expect(good.ok).toBe(true);
    expect(calls[1].body.expected_updated_at).toBe(V1);
    expect(saver.version).toBe(V2);
  });

  it("leaves the version as it was after another bad status, with the server's message", async () => {
    const { fetchImpl } = scriptedFetch([() => json(500, { error: "boom" })]);
    const saver = createPostSaver({ postId: "p1", version: V1 }, fetchImpl);

    expect(await saver.save({ title: "a" })).toMatchObject({
      ok: false,
      conflict: false,
      status: 500,
      message: "boom",
    });
    expect(saver.version).toBe(V1);
  });

  it("creates a post with POST and no version, then saves with PUT and the version from the POST response", async () => {
    let releasePost: (res: Response) => void = () => {};
    const { fetchImpl, calls } = scriptedFetch([
      () => new Promise<Response>((resolve) => (releasePost = resolve)),
      () => json(200, { id: "new-1", updated_at: V3 }),
    ]);
    const saver = createPostSaver({ postId: null, version: null }, fetchImpl);

    const first = saver.save({ title: "a", is_published: false });
    // Pressed again before the first answer: it must wait, then become a PUT.
    const second = saver.save({ title: "a", is_published: true });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls).toHaveLength(1);
    releasePost(json(200, { id: "new-1", updated_at: V2 }));
    const [a, b] = await Promise.all([first, second]);

    expect(a).toMatchObject({ ok: true, created: true });
    expect(b).toMatchObject({ ok: true, created: false });
    expect(calls).toEqual([
      { url: "/api/posts", method: "POST", body: { title: "a", is_published: false } },
      {
        url: "/api/posts/new-1",
        method: "PUT",
        body: { title: "a", is_published: true, expected_updated_at: V2 },
      },
    ]);
    expect(saver.postId).toBe("new-1");
    expect(saver.version).toBe(V3);
  });

  it("stays a POST when the create failed", async () => {
    const { fetchImpl, calls } = scriptedFetch([
      () => json(500, { error: "down" }),
      () => json(200, { id: "new-1", updated_at: V2 }),
    ]);
    const saver = createPostSaver({ postId: null, version: null }, fetchImpl);

    await saver.save({ title: "a" });
    await saver.save({ title: "a" });

    expect(calls.map((c) => c.method)).toEqual(["POST", "POST"]);
    expect(saver.postId).toBe("new-1");
  });

  it("reports a good answer that carries no version as a failure, and keeps the version it had", async () => {
    const { fetchImpl } = scriptedFetch([() => json(200, { id: "p1" })]);
    const saver = createPostSaver({ postId: "p1", version: V1 }, fetchImpl);

    const result = await saver.save({ title: "a" });

    expect(result).toMatchObject({ ok: false, conflict: false });
    expect(saver.version).toBe(V1);
  });
});
