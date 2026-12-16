import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ResumeReaderToast } from "@/components/resume/resume-reader-dialog";
import type { ReaderResume } from "@/lib/resume-storage";

// Any letter that only Vietnamese uses: the toast is shown to every visitor,
// so none may remain in what it renders.
const VIETNAMESE =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

const base: ReaderResume = {
  slug: "2026/12/01/e2e-baseline-post",
  title: "E2E baseline post",
  scrollPct: 0.42,
  updatedAt: 0,
};

function renderToast(entry: ReaderResume, handlers = {}) {
  return render(
    <ResumeReaderToast
      entry={entry}
      onDismiss={() => {}}
      onContinue={() => {}}
      {...handlers}
    />,
  );
}

describe("ResumeReaderToast", () => {
  it("labels the toast Reading and shows the post title", () => {
    renderToast({ ...base, headingText: "Baseline heading" });
    expect(screen.getByText("Reading")).toBeTruthy();
    expect(screen.getByText("E2E baseline post")).toBeTruthy();
  });

  it("offers to continue from the heading when the entry has one", () => {
    renderToast({ ...base, headingText: "Baseline heading" });
    expect(
      screen.getByRole("button", { name: "Continue from “Baseline heading”" }),
    ).toBeTruthy();
  });

  it("offers to continue from a percentage when the entry has no heading", () => {
    renderToast(base);
    expect(screen.getByRole("button", { name: "Continue from 42%" })).toBeTruthy();
  });

  it("has a Close button that dismisses", () => {
    const onDismiss = vi.fn();
    renderToast(base, { onDismiss });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("continues when the call to action is pressed", () => {
    const onContinue = vi.fn();
    renderToast(base, { onContinue });
    fireEvent.click(screen.getByRole("button", { name: "Continue from 42%" }));
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["with a heading", { ...base, headingText: "Baseline heading" }],
    ["without a heading", base],
  ])("renders no Vietnamese letter %s", (_name, entry) => {
    const { container } = renderToast(entry);
    const text = [
      container.textContent ?? "",
      ...Array.from(container.querySelectorAll("[aria-label]")).map(
        (el) => el.getAttribute("aria-label") ?? "",
      ),
    ].join(" ");
    expect(text).not.toMatch(VIETNAMESE);
  });
});
