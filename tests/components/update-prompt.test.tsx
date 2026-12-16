import { render, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UpdatePrompt } from "@/components/update-prompt";

vi.mock("@/lib/build-version", () => ({
  CURRENT_BUILD_ID: "build-old",
  isNewerBuild: (served: unknown) => served === "build-new",
}));
vi.mock("sonner", () => ({ toast: vi.fn() }));

beforeEach(() => {
  vi.mocked(toast).mockClear();
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => ({ buildId: "build-new" }),
    })),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("UpdatePrompt", () => {
  it("toasts in English when the server runs a newer build", async () => {
    render(<UpdatePrompt />);
    // Coming back to the tab is what triggers the check.
    document.dispatchEvent(new Event("visibilitychange"));

    await waitFor(() => expect(toast).toHaveBeenCalledTimes(1));
    expect(toast).toHaveBeenCalledWith(
      "A new version is available",
      expect.objectContaining({
        description: "Reload to use it.",
        action: expect.objectContaining({ label: "Reload" }),
      }),
    );
  });

  it("toasts once per deploy, not once per check", async () => {
    render(<UpdatePrompt />);
    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() => expect(toast).toHaveBeenCalledTimes(1));

    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    // Let the second check finish reading its response before counting toasts.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(toast).toHaveBeenCalledTimes(1);
  });
});
