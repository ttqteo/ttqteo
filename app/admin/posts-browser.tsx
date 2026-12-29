"use client";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  countPosts,
  datasetFor,
  filterAndSortPosts,
  paginate,
  type AdminPostsQuery,
} from "@/lib/admin-posts";
import type { UnifiedPost } from "@/lib/posts";
import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { AdminSidebar } from "./admin-sidebar";
import { FilterSheet } from "./filter-sheet";
import { PostsPager } from "./posts-pager";
import { PostsQueryProvider, usePostsQuery } from "./posts-query";
import { PostsTable } from "./posts-table";
import { SearchInput } from "./search-input";

/**
 * The whole posts screen, driven from one copy of the data.
 *
 * `UnifiedPost` is a list row — no body, no content — so the full active and
 * trash sets are about 15KB of payload for this repo, and the loader already
 * had to read both of them anyway to produce the counters. Handing them over
 * once buys every filter, sort and keystroke for free, where each used to be a
 * round trip that re-queried Supabase for the same rows.
 */
export function PostsBrowser({
  active,
  trash,
  views,
  initialQuery,
}: {
  active: UnifiedPost[];
  trash: UnifiedPost[];
  /** Lifetime views by slug; null when they could not be read. */
  views: Record<string, number> | null;
  initialQuery: AdminPostsQuery;
}) {
  return (
    <PostsQueryProvider initialQuery={initialQuery}>
      <Browser active={active} trash={trash} views={views} />
    </PostsQueryProvider>
  );
}

function Browser({
  active,
  trash,
  views,
}: {
  active: UnifiedPost[];
  trash: UnifiedPost[];
  views: Record<string, number> | null;
}) {
  const { query } = usePostsQuery();

  // Counts are absolute — each is how many posts a view holds regardless of
  // which one is open — so they only change when the data does, not the query.
  const counts = useMemo(() => countPosts(active, trash), [active, trash]);
  const dataset = datasetFor(query.view, active, trash);
  const posts = useMemo(
    () => filterAndSortPosts(dataset, query, views ?? {}),
    [dataset, query, views],
  );
  // Pagination only slices the already filtered, sorted list — the browser
  // still holds and filters every post itself.
  const paged = useMemo(() => paginate(posts, query.page), [posts, query.page]);

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">posts</h1>
        <div className="flex items-center gap-2">
          {/* From lg up the toolbar has this link. */}
          <Button asChild variant="ghost" className="px-2 lg:hidden">
            <Link href="/admin/stats">stats</Link>
          </Button>
          {/* Phone only. Desktop filters from the sidebar below, where the
              counts are worth keeping on screen. */}
          <FilterSheet counts={counts} />
          {/* No type picker here: the editor's own Type select covers all four
              types. The format is picked here because it cannot be changed
              later. */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button>
                <PlusIcon className="w-4 h-4 mr-2" />
                New
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link href="/admin/edit/new">Bài thường</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/admin/edit/new?format=html">Bài HTML</Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-6">
        <AdminSidebar counts={counts} />
        <div className="min-w-0 flex-1 space-y-4">
          <SearchInput />
          <PostsTable
            posts={paged.items}
            views={views}
            query={query}
            isTrash={query.view === "trash"}
            total={dataset.length}
            matching={posts.length}
          />
          {paged.pageCount > 1 && (
            <PostsPager
              page={paged.page}
              pageCount={paged.pageCount}
              from={paged.from}
              to={paged.to}
              matching={posts.length}
            />
          )}
        </div>
      </div>
    </>
  );
}
