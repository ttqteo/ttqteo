import type { PostRow } from "@/lib/index-entries";
import Link from "next/link";

/**
 * The newest post, opening the blog list: an orange `latest` label with the
 * date and the read time in the left column, a larger light serif title, the
 * description when there is one, and `read →`. The whole block is one link, so
 * it carries its own label (`Latest post: <title>`) rather than the sum of its
 * lines.
 */
export function FeaturedPost({ post }: { post: PostRow }) {
  return (
    <Link
      href={post.href}
      aria-label={`Latest post: ${post.title}`}
      className="group mt-6 grid grid-cols-1 gap-x-12 gap-y-4 border-y border-border py-10 sm:grid-cols-[180px_minmax(0,1fr)] sm:pb-12"
    >
      <span className="flex flex-col gap-2 font-mono text-xs tabular-nums text-muted-foreground">
        <span className="text-brand">latest</span>
        <span>{post.date}</span>
        {post.readMinutes ? <span>{post.readMinutes} min read</span> : null}
      </span>
      <span className="flex min-w-0 flex-col gap-5">
        <span className="font-serif text-feature font-light transition-colors group-hover:text-brand">
          {post.title}
        </span>
        {post.description ? (
          <span className="max-w-[60ch] font-serif text-lg leading-snug text-ink-soft sm:text-xl">
            {post.description}
          </span>
        ) : null}
        <span className="font-mono text-[13px] text-muted-foreground transition-colors group-hover:text-brand">
          read →
        </span>
      </span>
    </Link>
  );
}
