import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getBlogReadMinutes } from "@/lib/markdown";
import { readMinutesOfMdx } from "@/lib/read-time";

describe("getBlogReadMinutes", () => {
  it("is the read time of the MDX file the blog page reads", async () => {
    const raw = readFileSync(
      path.join(process.cwd(), "contents", "blogs", "2025_05_31.mdx"),
      "utf-8",
    );
    const minutes = await getBlogReadMinutes("2025_05_31");
    expect(minutes).toBe(readMinutesOfMdx(raw));
    expect(minutes).toBeGreaterThanOrEqual(1);
  });

  it("is null when there is no such file", async () => {
    expect(await getBlogReadMinutes("2099/01/01/no-such-post")).toBeNull();
  });
});
