"use client";

import { PostYearList } from "@/components/post-year-list";
import { pickFeatured, type PostRow } from "@/lib/index-entries";
import { countTagLists } from "@/lib/tags";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { FeaturedPost } from "./featured-post";

const PAGE_SIZE = 20;

/** A press target a finger can hit: the filter and the paging links are small mono text. */
const CONTROL =
  "inline-flex min-h-11 items-center font-mono text-xs transition-colors hover:text-brand";

/** The end of the paging: the same size as a live link, so the row does not jump. */
const DISABLED = "inline-flex min-h-11 items-center font-mono text-xs opacity-40";

function hrefFor(page: number, tag: string | null) {
  const params = new URLSearchParams();
  if (tag) params.set("tag", tag);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/blog?${query}` : "/blog";
}

function pageFromSearch(search: string) {
  const raw = new URLSearchParams(search).get("page");
  return Math.max(1, parseInt(raw ?? "1", 10) || 1);
}

function tagFromSearch(search: string) {
  const raw = new URLSearchParams(search).get("tag");
  const tag = raw?.trim().toLowerCase();
  return tag ? tag : null;
}

/**
 * Pagination is client state rather than a `searchParams` read, so `/blog` can
 * be a static page whose first page of posts is real server-rendered HTML.
 * (`useSearchParams` would bail the whole subtree out to client rendering, and
 * reading `searchParams` on the server would force a render on every visit.)
 *
 * The newest post opens page 1 while no tag is chosen, and the 20-per-page
 * paging runs over the posts after it.
 */
export function BlogIndex({ rows }: { rows: PostRow[] }) {
  // Starts unfiltered on page 1 to match the server-rendered markup; a deep
  // link to ?tag=…&page=N is picked up right after mount.
  const [currentPage, setCurrentPage] = useState(1);
  const [activeTag, setActiveTag] = useState<string | null>(null);

  const tagCounts = useMemo(() => countTagLists(rows.map((row) => row.tags)), [rows]);

  const filtered = useMemo(
    () => (activeTag ? rows.filter((row) => row.tags.includes(activeTag)) : rows),
    [rows, activeTag],
  );

  const { featured, rest } = useMemo(
    () => pickFeatured(filtered, activeTag),
    [filtered, activeTag],
  );

  const totalPages = Math.max(1, Math.ceil(rest.length / PAGE_SIZE));

  useEffect(() => {
    const sync = () => {
      const { search } = window.location;
      setActiveTag(tagFromSearch(search));
      setCurrentPage(pageFromSearch(search));
    };

    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  // The loading skeleton can still be up when the browser looks for the anchor
  // of /blog#series, so go there once the page itself has arrived.
  useEffect(() => {
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, []);

  // A deep link can name a page past the end of a filtered list.
  const page = Math.min(currentPage, totalPages);

  const pageRows = useMemo(
    () => rest.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [rest, page],
  );

  const goTo = (next: number) => {
    setCurrentPage(next);
    window.history.pushState(null, "", hrefFor(next, activeTag));
    window.scrollTo({ top: 0 });
  };

  // Selecting a tag shrinks the list, so page N rarely survives the change.
  const chooseTag = (tag: string | null) => {
    setActiveTag(tag);
    setCurrentPage(1);
    window.history.pushState(null, "", hrefFor(1, tag));
  };

  const showFeatured = featured !== null && page === 1;

  return (
    <>
      {tagCounts.length > 0 && (
        <div
          role="group"
          aria-label="Filter by tag"
          className="-mt-4 mb-4 flex flex-wrap items-center gap-x-5"
        >
          <button
            type="button"
            onClick={() => chooseTag(null)}
            aria-pressed={activeTag === null}
            className={cn(
              CONTROL,
              activeTag === null ? "text-brand" : "text-muted-foreground",
            )}
          >
            all <span className="ml-1 tabular-nums">{rows.length}</span>
          </button>
          {tagCounts.map(({ tag, count }) => (
            <button
              key={tag}
              type="button"
              onClick={() => chooseTag(activeTag === tag ? null : tag)}
              aria-pressed={activeTag === tag}
              className={cn(CONTROL, activeTag === tag ? "text-brand" : "text-muted-foreground")}
            >
              {tag} <span className="ml-1 tabular-nums">{count}</span>
            </button>
          ))}
          <Link href="/tags" className={cn(CONTROL, "text-muted-foreground")}>
            all tags →
          </Link>
        </div>
      )}

      {showFeatured && <FeaturedPost post={featured} />}

      {filtered.length === 0 && (
        <p className="mt-6 font-mono text-[13px] text-muted-foreground">
          {activeTag ? `No posts tagged ${activeTag}.` : "No posts yet."}
        </p>
      )}

      <div className="mt-6">
        <PostYearList rows={pageRows} />
      </div>

      {totalPages > 1 && (
        <nav
          aria-label="Pagination"
          className="mt-12 flex items-center justify-between font-mono text-xs text-muted-foreground"
        >
          {page > 1 ? (
            <a
              href={hrefFor(page - 1, activeTag)}
              onClick={(e) => {
                e.preventDefault();
                goTo(page - 1);
              }}
              className={CONTROL}
            >
              ← prev
            </a>
          ) : (
            <span className={DISABLED}>← prev</span>
          )}
          <span>
            {page} / {totalPages}
          </span>
          {page < totalPages ? (
            <a
              href={hrefFor(page + 1, activeTag)}
              onClick={(e) => {
                e.preventDefault();
                goTo(page + 1);
              }}
              className={CONTROL}
            >
              next →
            </a>
          ) : (
            <span className={DISABLED}>next →</span>
          )}
        </nav>
      )}
    </>
  );
}
