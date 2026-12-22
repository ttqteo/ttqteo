import type { IndexEntry } from "@/components/portfolio/IndexTable";
import { getGithubStars } from "@/lib/github";

/**
 * `hidden` keeps an entry in the file but off both the homepage and /projects.
 * `featured` picks the entries the homepage shows; /projects lists them all, grouped by year.
 * `githubRepo` ("owner/name") adds the repo's live star count to the meta row.
 */
type ProjectIndexEntry = IndexEntry & {
  hidden?: boolean;
  featured?: boolean;
  githubRepo?: string;
};

const ALL_PROJECTS: ProjectIndexEntry[] = [
  {
    year: 2026,
    title: "arcterm",
    tagline:
      "Desktop cockpit for coding agents, running several side by side.",
    description:
      "Desktop cockpit for coding agents. Runs Claude Code, Codex, pi and friends side by side, surfaces what is blocked, and orchestrates multi-task plans across parallel workers in isolated worktrees.",
    stack: ["Tauri", "Go", "React", "SQLite"],
    urlLabel: "github.com/ttqteo/arcterm",
    href: "https://github.com/ttqteo/arcterm",
    external: true,
    featured: true,
  },
  {
    year: 2026,
    title: "vnstock-js starter",
    description:
      "Fork-and-deploy template for a Vietnamese stock price board on vnstock-js. Ships prompts, a CLAUDE.md and an MCP config so Claude Code can extend it with real market data.",
    stack: ["Next.js", "vnstock-js", "Vercel"],
    urlLabel: "vnstock-js-starter.vercel.app",
    href: "https://vnstock-js-starter.vercel.app",
    external: true,
  },
  {
    year: 2026,
    title: "Đồng Chi",
    description:
      "Split a group bill evenly or item by item, then spin a wheel to pick who pays. Runs in the browser, no sign-up, nothing stored on a server.",
    stack: ["Next.js", "TypeScript"],
    urlLabel: "dongchi-wine.vercel.app",
    href: "https://dongchi-wine.vercel.app",
    external: true,
  },
  {
    year: 2025,
    title: "vnstock-js",
    tagline:
      "Vietnam stock market data for TypeScript: library, CLI and MCP server.",
    description:
      "Open-source TypeScript package for Vietnam stock market data: prices, financials, screening, realtime WebSocket, technical indicators, a CLI and an MCP server for AI assistants.",
    stack: ["TypeScript", "Node", "MCP"],
    urlLabel: "npmjs.com/package/vnstock-js",
    href: "https://www.npmjs.com/package/vnstock-js",
    external: true,
    featured: true,
    githubRepo: "ttqteo/vnstock-js",
  },
  {
    year: 2025,
    title: "Finance Pro",
    tagline:
      "Spending, subscriptions and the Vietnamese stock board in one dashboard.",
    description:
      "Spending, subscriptions, gold prices and the Vietnamese stock board in one bilingual dashboard, with Postgres row-level security guarding every table.",
    stack: ["Next.js", "Supabase", "Hono", "Drizzle"],
    urlLabel: "finance.ttqteo.dev",
    href: "https://finance.ttqteo.dev/",
    external: true,
    featured: true,
  },
  {
    year: 2025,
    title: "vnstock-js docs",
    description:
      "Documentation site for vnstock-js: API reference, guides, and runnable examples for every data source the package covers.",
    stack: ["Next.js", "MDX"],
    urlLabel: "vnstock-js-docs.vercel.app",
    href: "https://vnstock-js-docs.vercel.app/",
    external: true,
  },
  {
    year: 2025,
    title: "mindmap renderer",
    description:
      "Create and visualize mindmaps with Mermaid syntax, then copy them to Notion or other platforms.",
    stack: ["React"],
    urlLabel: "ttqteo.dev/mindmap",
    href: "/mindmap",
  },
  {
    year: 2025,
    title: "news-crawler",
    description:
      "Scheduled crawler that pulls Vietnamese finance news from RSS feeds, deduplicates it, and publishes daily JSON files anyone can fetch.",
    stack: ["Python", "GitHub Actions", "GitHub Pages"],
    urlLabel: "ttqteo.github.io/news-crawler",
    href: "https://ttqteo.github.io/news-crawler/",
    external: true,
  },
  {
    year: 2026,
    title: "neurite",
    description:
      "AI-native neural knowledge system combining notes, semantic search, knowledge graphs, and document ingestion into a self-hosted workspace for learning and research.",
    stack: ["Next.js", "Supabase", "pgvector"],
    href: "https://github.com/ttqteo/neurite",
    external: true,
    hidden: true,
  },
];

const visible = ALL_PROJECTS.filter((p) => !p.hidden);

async function withStars(entries: ProjectIndexEntry[]): Promise<IndexEntry[]> {
  return Promise.all(
    entries.map(async ({ githubRepo, ...entry }) => {
      const stars = githubRepo ? await getGithubStars(githubRepo) : null;
      return stars === null ? entry : { ...entry, metric: `★ ${stars}` };
    }),
  );
}

export function getProjectIndex(): Promise<IndexEntry[]> {
  return withStars(visible);
}

export function getFeaturedProjectIndex(): Promise<IndexEntry[]> {
  return withStars(visible.filter((p) => p.featured));
}
