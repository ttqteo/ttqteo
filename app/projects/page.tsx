import type { Metadata } from "next";
import { PageFrame, PageTitle } from "@/components/page-frame";
import { IndexTable } from "@/components/portfolio/IndexTable";
import { getProjectIndex } from "@/data/projects";

export const metadata: Metadata = {
  title: "projects",
  description:
    "Open-source and personal projects by Tran Tu Quang (ttqteo), listed by year, with links to the code.",
  alternates: { canonical: "/projects" },
};

export default async function ProjectsPage() {
  const projects = await getProjectIndex();
  const byYear = new Map<number, typeof projects>();
  for (const p of projects) {
    const year = Number(p.year);
    byYear.set(year, [...(byYear.get(year) ?? []), p]);
  }
  const groups = [...byYear.entries()].sort((a, b) => b[0] - a[0]);

  return (
    <PageFrame>
      <PageTitle
        title="Projects"
        count={`${projects.length} ${projects.length === 1 ? "project" : "projects"}`}
        subtitle="Open-source and personal projects."
      />
      <div className="space-y-10">
        {groups.map(([year, items]) => (
          <section key={year}>
            <h2 className="font-mono text-xs tracking-widest text-muted-foreground mb-2">
              {year}
            </h2>
            <IndexTable entries={items} showYear={false} />
          </section>
        ))}
      </div>
    </PageFrame>
  );
}
