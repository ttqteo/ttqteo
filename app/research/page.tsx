import type { Metadata } from "next";
import { PageFrame, PageTitle } from "@/components/page-frame";
import {
  PublicationList,
  ServiceList,
} from "@/components/portfolio/PublicationList";
import {
  RESEARCH_UPDATED,
  SELF,
  publications,
  reviewLine,
  service,
} from "@/data/research";

export const metadata: Metadata = {
  title: "research",
  description:
    "Research by Tran Tu Quang on software supply-chain security, vulnerability reproduction, and how to evaluate both. Publications and code.",
  alternates: { canonical: "/research" },
};

function SectionHeader({ title }: { title: string }) {
  return (
    <h2 className="font-mono text-xs uppercase tracking-widest text-muted-foreground mb-4">
      {title}
    </h2>
  );
}

export default function ResearchPage() {
  return (
    <PageFrame>
      <PageTitle
        title="Research"
        subtitle={
          <>
            Software supply-chain security, vulnerability reproduction, and the
            evaluation methodology around both.
            <span className="mt-3 block font-mono text-xs text-muted-foreground/70">
              last updated {RESEARCH_UPDATED}
              {reviewLine && ` · ${reviewLine}`}
            </span>
          </>
        }
      />

      {publications.length > 0 && (
        <section className="mb-12">
          <SectionHeader title="Publications" />
          <PublicationList entries={publications} self={SELF} />
        </section>
      )}

      {service.length > 0 && (
        <section className="mb-12">
          <SectionHeader title="Service" />
          <ServiceList entries={service} />
        </section>
      )}
    </PageFrame>
  );
}
