import { WrittenRow } from "@/components/portfolio/WrittenRow";
import type { PostRow } from "@/lib/index-entries";

/**
 * Posts as Written rows, one section per year, newest year first. The year is
 * a light serif heading and the date sits in each row's left column. It holds
 * no state, so `/blog` (a client list) and `/tags/[tag]` (a server page) both
 * render it. Within a year the rows keep the order they come in.
 */
export function PostYearList({ rows }: { rows: PostRow[] }) {
  const byYear = new Map<number, PostRow[]>();
  for (const row of rows) {
    const inYear = byYear.get(row.year);
    if (inYear) inYear.push(row);
    else byYear.set(row.year, [row]);
  }
  const years = [...byYear.keys()].sort((a, b) => b - a);

  return (
    <div className="flex flex-col gap-14">
      {years.map((year) => (
        <section key={year}>
          <h2 className="mb-5 font-serif text-lane font-light">{year}</h2>
          <ul>
            {byYear.get(year)!.map((row) => (
              <WrittenRow key={row.href} href={row.href} meta={row.date} title={row.title} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
