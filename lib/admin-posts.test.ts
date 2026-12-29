import { describe, expect, it } from "vitest";
import {
  buildQueryString,
  countPosts,
  datasetFor,
  filterAndSortPosts,
  pageList,
  paginate,
  parseQuery,
  selectableIds,
  DEFAULT_QUERY,
  type AdminPostsQuery,
} from "@/lib/admin-posts";
import type { UnifiedPost } from "@/lib/posts";

function post(overrides: Partial<UnifiedPost> & { id: string }): UnifiedPost {
  return {
    slug: `slug-${overrides.id}`,
    title: `Post ${overrides.id}`,
    type: "article",
    isPublished: true,
    source: "supabase",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

const query = (overrides: Partial<AdminPostsQuery> = {}): AdminPostsQuery => ({
  ...DEFAULT_QUERY,
  ...overrides,
});

describe("parseQuery", () => {
  it("falls back to defaults for unknown values", () => {
    expect(parseQuery({ view: "nope", sort: "banana", dir: "sideways" })).toEqual(
      DEFAULT_QUERY,
    );
  });

  it("reads recognized values and trims the search term", () => {
    expect(parseQuery({ view: "draft", sort: "title", dir: "asc", q: "  hi " })).toEqual({
      view: "draft",
      sort: "title",
      dir: "asc",
      q: "hi",
      page: 1,
    });
  });

  it("keeps a sort by views, so a reload does not lose it", () => {
    expect(parseQuery({ sort: "views" }).sort).toBe("views");
  });

  it("reads the page number, falling back to 1 for anything invalid", () => {
    expect(parseQuery({}).page).toBe(1);
    expect(parseQuery({ page: "3" }).page).toBe(3);
    expect(parseQuery({ page: "0" }).page).toBe(1);
    expect(parseQuery({ page: "-1" }).page).toBe(1);
    expect(parseQuery({ page: "abc" }).page).toBe(1);
    expect(parseQuery({ page: "2.5" }).page).toBe(1);
  });

  it("takes the first value when a param repeats", () => {
    expect(parseQuery({ view: ["draft", "published"] }).view).toBe("draft");
  });

  it("maps the retired status/type/source params onto a view", () => {
    expect(parseQuery({ status: "draft" }).view).toBe("draft");
    expect(parseQuery({ type: "guide" }).view).toBe("guide");
    expect(parseQuery({ source: "mdx" }).view).toBe("mdx");
  });

  it("ignores legacy params that were already 'all'", () => {
    expect(parseQuery({ status: "all", type: "all" }).view).toBe("all");
  });

  it("prefers an explicit view over a legacy param", () => {
    expect(parseQuery({ view: "trash", status: "draft" }).view).toBe("trash");
  });
});

describe("buildQueryString", () => {
  it("omits defaults", () => {
    expect(buildQueryString(DEFAULT_QUERY)).toBe("");
  });

  it("keeps only non-default values", () => {
    expect(buildQueryString(query({ view: "draft", sort: "title" }))).toBe(
      "?view=draft&sort=title",
    );
  });

  it("leaves out page 1", () => {
    expect(buildQueryString(query({ page: 1 }))).toBe("");
  });

  it("writes page after the other params, when above 1", () => {
    expect(buildQueryString(query({ view: "draft", page: 2 }))).toBe(
      "?view=draft&page=2",
    );
  });
});

describe("paginate", () => {
  const items = Array.from({ length: 120 }, (_, i) => i + 1);

  it("slices the first page", () => {
    const result = paginate(items, 1);
    expect(result.items).toHaveLength(50);
    expect(result.items[0]).toBe(1);
    expect(result.items[49]).toBe(50);
    expect(result.from).toBe(1);
    expect(result.to).toBe(50);
    expect(result.pageCount).toBe(3);
    expect(result.page).toBe(1);
  });

  it("slices the last, partial page", () => {
    const result = paginate(items, 3);
    expect(result.items).toHaveLength(20);
    expect(result.from).toBe(101);
    expect(result.to).toBe(120);
  });

  it("clamps a page number past the end", () => {
    const result = paginate(items, 9);
    expect(result.page).toBe(3);
    expect(result.from).toBe(101);
    expect(result.to).toBe(120);
  });

  it("handles an empty list", () => {
    const result = paginate([], 1);
    expect(result.items).toEqual([]);
    expect(result.page).toBe(1);
    expect(result.pageCount).toBe(1);
    expect(result.from).toBe(0);
    expect(result.to).toBe(0);
  });

  it("reports one page when the count matches the page size exactly", () => {
    const result = paginate(Array.from({ length: 50 }, (_, i) => i), 1);
    expect(result.pageCount).toBe(1);
  });
});

describe("pageList", () => {
  it("returns just the page for a single-page list", () => {
    expect(pageList(1, 1)).toEqual([1]);
  });

  it("returns every page when there are few enough", () => {
    expect(pageList(2, 4)).toEqual([1, 2, 3, 4]);
  });

  it("gaps in the middle become an ellipsis", () => {
    expect(pageList(1, 10)).toEqual([1, 2, "…", 10]);
    expect(pageList(4, 10)).toEqual([1, 2, 3, 4, 5, "…", 10]);
    expect(pageList(5, 10)).toEqual([1, "…", 4, 5, 6, "…", 10]);
    expect(pageList(10, 10)).toEqual([1, "…", 9, 10]);
  });
});

describe("countPosts", () => {
  const active = [
    post({ id: "1", isPublished: true, type: "article", source: "supabase" }),
    post({ id: "2", isPublished: false, type: "article", source: "supabase" }),
    post({ id: "3", isPublished: true, type: "guide", source: "mdx" }),
  ];
  const trash = [post({ id: "4", deletedAt: "2026-02-01T00:00:00.000Z" })];

  it("counts each view independently", () => {
    expect(countPosts(active, trash)).toEqual({
      all: 3,
      published: 2,
      draft: 1,
      trash: 1,
      article: 2,
      guide: 1,
      supabase: 2,
      mdx: 1,
    });
  });

  it("does not depend on which view is open", () => {
    // The whole point of dropping stacked filters: counts never move.
    expect(countPosts(active, trash)).toEqual(countPosts(active, trash));
  });
});

describe("datasetFor", () => {
  const active = [post({ id: "1" })];
  const trash = [post({ id: "2" }), post({ id: "3" })];

  it("reads the trash dataset only for the trash view", () => {
    expect(datasetFor("trash", active, trash)).toBe(trash);
    expect(datasetFor("all", active, trash)).toBe(active);
    expect(datasetFor("mdx", active, trash)).toBe(active);
  });
});

describe("filterAndSortPosts", () => {
  const posts = [
    post({ id: "a", title: "Banana", isPublished: true, type: "article", source: "supabase", updatedAt: "2026-03-01T00:00:00.000Z", createdAt: "2026-01-03T00:00:00.000Z" }),
    post({ id: "b", title: "apple", isPublished: false, type: "article", source: "supabase", updatedAt: "2026-05-01T00:00:00.000Z", createdAt: "2026-01-01T00:00:00.000Z" }),
    post({ id: "c", title: "Cherry", isPublished: true, type: "guide", source: "mdx", updatedAt: "2026-04-01T00:00:00.000Z", createdAt: "2026-01-02T00:00:00.000Z" }),
  ];
  const ids = (result: UnifiedPost[]) => result.map((p) => p.id);

  it("selects by status view", () => {
    expect(ids(filterAndSortPosts(posts, query({ view: "draft" })))).toEqual(["b"]);
    expect(ids(filterAndSortPosts(posts, query({ view: "published" })))).toEqual(["c", "a"]);
  });

  it("selects by type and source view", () => {
    expect(ids(filterAndSortPosts(posts, query({ view: "guide" })))).toEqual(["c"]);
    expect(ids(filterAndSortPosts(posts, query({ view: "mdx" })))).toEqual(["c"]);
  });

  it("keeps everything for the all and trash views", () => {
    expect(ids(filterAndSortPosts(posts, query({ view: "all" })))).toEqual(["b", "c", "a"]);
    expect(ids(filterAndSortPosts(posts, query({ view: "trash" })))).toEqual(["b", "c", "a"]);
  });

  it("searches title and slug within the view, case-insensitively", () => {
    expect(ids(filterAndSortPosts(posts, query({ q: "BANA" })))).toEqual(["a"]);
    expect(ids(filterAndSortPosts(posts, query({ q: "slug-c" })))).toEqual(["c"]);
    expect(ids(filterAndSortPosts(posts, query({ view: "draft", q: "banana" })))).toEqual([]);
  });

  it("sorts by edited date, newest first by default", () => {
    expect(ids(filterAndSortPosts(posts, query()))).toEqual(["b", "c", "a"]);
    expect(ids(filterAndSortPosts(posts, query({ dir: "asc" })))).toEqual(["a", "c", "b"]);
  });

  it("sorts by created date", () => {
    expect(ids(filterAndSortPosts(posts, query({ sort: "created" })))).toEqual(["a", "c", "b"]);
  });

  it("sorts by title without letting case decide the order", () => {
    expect(ids(filterAndSortPosts(posts, query({ sort: "title", dir: "asc" })))).toEqual(["b", "a", "c"]);
  });

  it("leaves the input array untouched", () => {
    const original = [...posts];
    filterAndSortPosts(posts, query({ sort: "title" }));
    expect(posts).toEqual(original);
  });

  it("sorts by views, with a post that has none counted as 0", () => {
    const views = { "slug-a": 12, "slug-c": 3 };
    expect(ids(filterAndSortPosts(posts, query({ sort: "views" }), views))).toEqual(["a", "c", "b"]);
    expect(ids(filterAndSortPosts(posts, query({ sort: "views", dir: "asc" }), views))).toEqual(["b", "c", "a"]);
  });

  it("puts the last edited first among posts with the same views", () => {
    expect(ids(filterAndSortPosts(posts, query({ sort: "views" }), { "slug-a": 1 }))).toEqual(["a", "b", "c"]);
  });
});

describe("guide view", () => {
  it("counts and filters the guide view", () => {
    const guides = [post({ id: "g1", type: "guide" }), post({ id: "p1" })];
    expect(countPosts(guides, []).guide).toBe(1);
    expect(
      filterAndSortPosts(guides, query({ view: "guide" })).map((p) => p.id),
    ).toEqual(["g1"]);
  });
});

describe("selectableIds", () => {
  it("returns only supabase ids, so bulk actions never target mdx files", () => {
    const posts = [
      post({ id: "a", source: "supabase" }),
      post({ id: "b", source: "mdx" }),
      post({ id: "c", source: "supabase" }),
    ];
    expect(selectableIds(posts)).toEqual(["a", "c"]);
  });
});
