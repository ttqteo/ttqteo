import { IndexTable } from "@/components/portfolio/IndexTable";
import { getProjectIndex } from "@/data/projects";

export const metadata = { title: "projects" };

export default async function ProjectsPage() {
  const projects = await getProjectIndex();
  const byYear = new Map<number, typeof projects>();
  for (const p of projects) {
    const year = Number(p.year);
    byYear.set(year, [...(byYear.get(year) ?? []), p]);
  }
  const groups = [...byYear.entries()].sort((a, b) => b[0] - a[0]);

  return (
    <div className="max-w-[720px] mx-auto px-4 py-12">
      <header className="mb-8">
        <h1 className="text-4xl">Projects</h1>
        <p className="mt-2 text-muted-foreground">
          Open-source and personal projects.
        </p>
      </header>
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
    </div>
  );
}
