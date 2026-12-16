import { currently } from "@/data/currently";

export function CurrentlyBlock() {
  return (
    <section aria-labelledby="currently-heading" className="mt-14 sm:mt-16">
      <h2
        id="currently-heading"
        className="mb-4 font-mono text-xs text-muted-foreground"
      >
        currently
      </h2>
      <ul className="space-y-2">
        {currently.lines.map((line) => (
          <li key={line} className="font-serif text-lg leading-snug sm:text-xl">
            {line}
          </li>
        ))}
      </ul>
    </section>
  );
}
