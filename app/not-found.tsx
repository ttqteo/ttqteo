import Link from "next/link";
import { BackLink, PageFrame, PageTitle } from "@/components/page-frame";

export default function NotFound() {
  return (
    <PageFrame>
      <PageTitle title="Not found" subtitle="There is no page at this address." />
      <div className="flex flex-wrap gap-x-8">
        <BackLink href="/">home</BackLink>
        <Link
          href="/blog"
          className="inline-flex min-h-11 items-center font-mono text-[13px] text-muted-foreground transition-colors hover:text-brand"
        >
          blog →
        </Link>
      </div>
    </PageFrame>
  );
}
