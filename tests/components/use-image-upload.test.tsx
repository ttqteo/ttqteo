import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useImageUpload } from "@/components/use-image-upload";

type Outcome = { data: unknown; error: { message: string } | null };

/** One entry per upload in flight: it ends the upload, well or badly. */
const { pending } = vi.hoisted(() => ({ pending: [] as ((outcome: Outcome) => void)[] }));

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/lib/supabase-browser", () => ({
  createSupabaseBrowserClient: () => ({
    storage: {
      from: () => ({
        upload: () => new Promise<Outcome>((resolve) => pending.push(resolve)),
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://images.test/${path}` } }),
      }),
    },
  }),
}));

// A GIF goes up as it is, so no conversion runs.
const gif = () => new File(["GIF89a"], "picture.gif", { type: "image/gif" });

const end = async (index: number, outcome: Outcome) => {
  await act(async () => {
    pending[index](outcome);
  });
};
const good: Outcome = { data: {}, error: null };
const bad: Outcome = { data: null, error: { message: "no room" } };

beforeEach(() => {
  pending.length = 0;
});
afterEach(cleanup);

describe("useImageUpload", () => {
  it.each([
    ["success", good],
    ["failure", bad],
  ])("stays uploading until the last upload ends, by %s", async (_how, last) => {
    const { result } = renderHook(() => useImageUpload());
    await act(async () => {
      void result.current.uploadImage(gif());
      void result.current.uploadImage(gif());
    });
    expect(result.current.isUploading).toBe(true);

    await end(0, good);
    expect(result.current.isUploading).toBe(true);

    await end(1, last);
    expect(result.current.isUploading).toBe(false);
  });
});
