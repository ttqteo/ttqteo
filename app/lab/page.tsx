import { PageFrame, PageTitle } from "@/components/page-frame";
import { IndexTable } from "@/components/portfolio/IndexTable";
import type {
  IndexEntry,
  IndexEntryType,
} from "@/components/portfolio/IndexTable";
import { labStaticIndex } from "@/data/lab";
import { getPublishedPosts } from "@/lib/posts";

// Published-only listing: ISR instead of force-dynamic, so navigating here is
// served from the cache rather than a fresh render on every visit.
export const revalidate = 300;
export const metadata = { title: "lab" };

export default async function LabPage() {
  // `reading` and `paper` used to feed this page. Collapsing the post types
  // left nothing to filter on: the three posts that qualified are articles now
  // and list on /blog, where they already rendered. What remains is the curated
  // index, which was always the larger half of this page.
  const merged = [...labStaticIndex].sort((a, b) =>
    String(b.year).localeCompare(String(a.year)),
  );

  return (
    <PageFrame>
      <PageTitle
        title="Lab & Research"
        subtitle="Experiments, notes, reading list, paper drafts. Things in motion."
      />
      <IndexTable entries={merged} />
    </PageFrame>
  );
}
