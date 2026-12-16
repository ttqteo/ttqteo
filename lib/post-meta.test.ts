import { describe, expect, it } from "vitest";
import {
  blogMetaItems,
  chapterMetaItems,
  databasePostUpdatedAt,
  mdxPostUpdatedAt,
} from "@/lib/post-meta";

describe("databasePostUpdatedAt", () => {
  const created = "2026-10-20T09:00:00.000000+00:00";

  it("shows nothing when the post was updated 23 hours after it was created", () => {
    expect(databasePostUpdatedAt(created, "2026-10-21T08:00:00.000000+00:00")).toBeNull();
  });

  it("shows the updated date from 24 hours on", () => {
    expect(databasePostUpdatedAt(created, "2026-10-21T09:00:00.000000+00:00")).toBe(
      "2026-10-21T09:00:00.000000+00:00",
    );
  });

  it("shows nothing when the two timestamps are the same", () => {
    expect(databasePostUpdatedAt(created, created)).toBeNull();
  });

  it("shows nothing when a timestamp cannot be read", () => {
    expect(databasePostUpdatedAt(created, "not a date")).toBeNull();
    expect(databasePostUpdatedAt("not a date", created)).toBeNull();
  });
});

describe("mdxPostUpdatedAt", () => {
  it("shows the date only when the frontmatter declares one", () => {
    expect(mdxPostUpdatedAt("2026-01-03")).toBe("2026-01-03");
    expect(mdxPostUpdatedAt(undefined)).toBeNull();
    expect(mdxPostUpdatedAt("")).toBeNull();
    expect(mdxPostUpdatedAt("   ")).toBeNull();
  });
});

describe("blogMetaItems", () => {
  it("is the date and the read time, with no updated item, in that order", () => {
    expect(
      blogMetaItems({ date: "2026-10-20T09:00:00+00:00", updatedAt: null, minutes: 4 }),
    ).toEqual(["20 Oct 2026", "4 min read"]);
  });

  it("puts the updated item between the date and the read time", () => {
    expect(
      blogMetaItems({
        date: "2026-10-20T09:00:00+00:00",
        updatedAt: "2026-10-23T09:00:00+00:00",
        minutes: 1,
      }),
    ).toEqual(["20 Oct 2026", "updated 23 Oct 2026", "1 min read"]);
  });

  it("reads a bare MDX date as that calendar day", () => {
    expect(blogMetaItems({ date: "2025-05-31", updatedAt: null, minutes: 3 })).toEqual([
      "31 May 2025",
      "3 min read",
    ]);
    expect(blogMetaItems({ date: "31-05-2025", updatedAt: "2025-06-02", minutes: 3 })).toEqual([
      "31 May 2025",
      "updated 2 Jun 2025",
      "3 min read",
    ]);
  });
});

describe("chapterMetaItems", () => {
  it("starts with the chapter number and the series name in lowercase", () => {
    expect(
      chapterMetaItems({
        number: "1.4",
        seriesTitle: "System Design",
        updatedAt: "2026-11-22T09:00:00+00:00",
        minutes: 22,
      }),
    ).toEqual(["chapter 1.4 · system design", "updated 22 Nov 2026", "22 min read"]);
  });

  it("always carries the updated date of the chapter", () => {
    const items = chapterMetaItems({
      number: "2.1",
      seriesTitle: "Java Core",
      updatedAt: "2026-11-21T09:00:00+00:00",
      minutes: 1,
    });
    expect(items[1]).toBe("updated 21 Nov 2026");
  });

  it("names only the series when the chapter has no number", () => {
    expect(
      chapterMetaItems({
        number: null,
        seriesTitle: "System Design",
        updatedAt: "2026-11-22T09:00:00+00:00",
        minutes: 2,
      })[0],
    ).toBe("system design");
  });
});
