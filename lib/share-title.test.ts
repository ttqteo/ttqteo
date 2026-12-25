import { describe, expect, it } from "vitest";
import { fitShareTitle } from "./share-title";

describe("fitShareTitle", () => {
  it("keeps a title that fits, and draws a shorter one larger", () => {
    const short = fitShareTitle("Caching");
    const long = fitShareTitle("Measuring What the LLM Adds in an Agentic Pipeline for Proof-of-Vulnerability Generation");
    expect(short.text).toBe("Caching");
    expect(long.text).toMatch(/Generation$/);
    expect(short.size).toBeGreaterThan(long.size);
  });

  it("cuts a very long title at the end of a word", () => {
    const { text } = fitShareTitle("word, ".repeat(40));
    expect(text.length).toBeLessThanOrEqual(110);
    expect(text).toMatch(/word…$/);
  });

  it("makes the font smaller for a long word", () => {
    expect(fitShareTitle("a".repeat(28)).size).toBeLessThan(fitShareTitle("aaaa ".repeat(5)).size);
  });
});
