import { FadedScroll } from "@/components/faded-scroll";
import { LikeButton } from "@/components/like-button";
import { BackLink, PageFrame } from "@/components/page-frame";
import {
  ReaderContent,
  ReaderControlsAnchor,
  ReaderSidebar,
  ScrollToTopButton,
} from "@/components/reader-controls";
import { ReaderProgressTracker } from "@/components/resume/reader-progress-tracker";
import { ScrollRestorer } from "@/components/resume/scroll-restorer";
import TocObserver from "@/components/toc-observer";
import { ViewTracker } from "@/components/view-tracker";
import Link from "next/link";

export type ReaderToc = { level: number; text: string; href: string };

/**
 * Shell đọc bài dùng chung cho /blog/[...slug] và /series/[topic]/[...slug]:
 * back link, title, description, một hàng meta mono, tags, TOC sidebar, reader
 * controls, progress tracking. Nội dung bài và footer khác nhau giữa hai trang
 * nên là slots; `metaItems` là các ô của hàng meta (lib/post-meta.ts), cách
 * nhau bằng khoảng trắng, không có dấu phân cách.
 */
export function ReaderArticle({
  slug,
  title,
  backHref,
  backLabel,
  headerAction,
  description,
  metaItems,
  tags = [],
  tocs,
  footer,
  children,
}: {
  slug: string;
  title: string;
  backHref: string;
  backLabel: string;
  headerAction?: React.ReactNode;
  description?: string | null;
  metaItems: string[];
  tags?: string[];
  tocs: ReaderToc[];
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <PageFrame>
      <div className="relative flex min-h-[70vh] gap-10">
        <ReaderControlsAnchor hasToc={tocs.length > 0} />
        <article className="mx-auto min-w-0 max-w-[920px] flex-1 lg:mx-0">
          <div className="flex items-center justify-between">
            <BackLink href={backHref}>{backLabel}</BackLink>
            {headerAction}
          </div>
          <h1 className="mt-5 font-serif text-title font-light sm:mt-6">{title}</h1>
          {description && (
            <p className="mt-4 max-w-[40em] font-serif text-lg leading-snug text-ink-soft sm:mt-5 sm:text-[21px] sm:leading-[1.45]">
              {description}
            </p>
          )}
          <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 font-mono text-xs text-muted-foreground">
            {metaItems.map((item) => (
              <span key={item}>{item}</span>
            ))}
            {tags.map((tag) => (
              <Link
                key={tag}
                href={`/tags/${encodeURIComponent(tag.toLowerCase())}`}
                className="transition-colors hover:text-brand"
              >
                #{tag}
              </Link>
            ))}
          </div>

          {/* Body headings are serif at weight 400 whatever font the reader
              picks, so they always match the title. The rule lives here and
              not in PostBody or Typography: the editor preview renders those
              too, and /admin must not change. */}
          <div className="mt-8 w-full border-t border-border pt-8 sm:mt-10 sm:pt-9 prose-h1:font-serif prose-h2:font-serif prose-h3:font-serif prose-h4:font-serif prose-h1:font-normal prose-h2:font-normal prose-h3:font-normal prose-h4:font-normal prose-h2:text-2xl prose-h3:text-xl prose-h4:text-lg prose-h2:mt-10 prose-h2:mb-3 prose-h3:mt-6 prose-h3:mb-2">
            <ReaderContent>{children}</ReaderContent>
          </div>
          <div className="mt-10">
            <LikeButton slug={slug} />
          </div>
          {footer}
        </article>

        <ReaderSidebar hasToc={tocs.length > 0}>
          {tocs.length > 0 && (
            <p className="mb-3 font-mono text-xs text-muted-foreground">contents</p>
          )}
          <FadedScroll className="min-h-0 flex-1 pb-2 pt-0.5 pr-2">
            <TocObserver data={tocs} />
          </FadedScroll>
        </ReaderSidebar>
        <ScrollToTopButton />
        <ReaderProgressTracker slug={slug} title={title} />
        <ScrollRestorer slug={slug} />
        <ViewTracker slug={slug} />
      </div>
    </PageFrame>
  );
}
