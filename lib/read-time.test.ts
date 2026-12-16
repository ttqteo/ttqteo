import { describe, expect, it } from "vitest";
import { readMinutes, readMinutesOfMdx, WORDS_PER_MINUTE } from "@/lib/read-time";

const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

describe("readMinutes", () => {
  it("reads at 200 words a minute and rounds up", () => {
    expect(WORDS_PER_MINUTE).toBe(200);
    expect(readMinutes(`<p>${words(400)}</p>`)).toBe(2);
    expect(readMinutes(`<p>${words(401)}</p>`)).toBe(3);
    expect(readMinutes(`<p>${words(200)}</p>`)).toBe(1);
  });

  it("is never under one minute", () => {
    expect(readMinutes("")).toBe(1);
    expect(readMinutes("<p></p>")).toBe(1);
    expect(readMinutes("two words")).toBe(1);
  });

  it("does not count tag names or attribute values", () => {
    const markup = `<div class="alpha beta gamma delta"><img src="https://example.com/a.png" alt=""><span data-x="one two three">${words(200)}</span></div>`;
    expect(readMinutes(markup)).toBe(1);
    // One more real word tips it over, which shows the markup was not counted.
    expect(readMinutes(`${markup}<p>extra</p>`)).toBe(2);
  });

  it("does not count entities", () => {
    expect(readMinutes(`<p>${words(200)}&nbsp;&amp;&#8217;</p>`)).toBe(1);
  });

  it("counts the text of a markdown link and not its URL", () => {
    const link = "[one two three](https://example.com/some/long/path-with-words)";
    expect(readMinutes(`${words(197)} ${link}`)).toBe(1);
    expect(readMinutes(`${words(198)} ${link}`)).toBe(2);
    // An image counts its alt text only.
    expect(readMinutes(`${words(199)} ![alt](https://example.com/a-b-c.png)`)).toBe(1);
    expect(readMinutes(`${words(199)} ![alt text](https://example.com/a-b-c.png)`)).toBe(2);
  });

  it("counts each Vietnamese syllable as a word", () => {
    const syllables = "Tiếng Việt có dấu và mỗi âm tiết là từ";
    expect(syllables.split(" ")).toHaveLength(10);
    expect(readMinutes(Array(20).fill(syllables).join(" "))).toBe(1);
    expect(readMinutes(Array(20).fill(syllables).join(" ") + " thêm")).toBe(2);
    // Decomposed letters (base letter plus combining marks) are still one word.
    expect(readMinutes(Array(20).fill(syllables.normalize("NFD")).join(" "))).toBe(1);
    expect(readMinutes(Array(20).fill(syllables.normalize("NFD")).join(" ") + " thêm")).toBe(2);
  });
});

describe("readMinutesOfMdx", () => {
  it("does not count the frontmatter", () => {
    const frontmatter = `---\ntitle: ${words(500)}\ndescription: ${words(300)}\n---\n`;
    expect(readMinutesOfMdx(`${frontmatter}Short body.`)).toBe(1);
    expect(readMinutesOfMdx(`${frontmatter}${words(201)}`)).toBe(2);
  });

  it("reads a file with no frontmatter as it is", () => {
    expect(readMinutesOfMdx(words(401))).toBe(3);
  });
});
