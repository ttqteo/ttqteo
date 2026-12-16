import { WrittenRow } from "../WrittenRow";
import { Scene, SceneHead } from "./Scene";

export type WrittenEntry = {
  date: string;
  title: string;
  href: string;
};

/**
 * Scene six: the three most recent posts, as a list of titles and nothing
 * else. No excerpt and no tags — this is a doorway to /blog, not the index.
 */
export function WrittenScene({
  entries,
  total,
}: {
  entries: WrittenEntry[];
  total: number;
}) {
  return (
    <Scene id="written" labelledBy="written-title">
      <SceneHead
        id="written-title"
        title="Written"
        href="/blog"
        linkLabel={`see all ${total} →`}
      />
      <ul>
        {entries.map((entry) => (
          <WrittenRow
            key={entry.href}
            href={entry.href}
            meta={entry.date}
            title={entry.title}
            className="reveal"
          />
        ))}
      </ul>
    </Scene>
  );
}
