import { BuiltScene } from "@/components/portfolio/scenes/BuiltScene";
import { ContactScene } from "@/components/portfolio/scenes/ContactScene";
import { Diptych } from "@/components/portfolio/scenes/Diptych";
import { ExperienceScene } from "@/components/portfolio/scenes/ExperienceScene";
import { NameScene } from "@/components/portfolio/scenes/NameScene";
import { ResearchScene } from "@/components/portfolio/scenes/ResearchScene";
import { RevealRoot } from "@/components/portfolio/scenes/RevealRoot";
import { SceneBar } from "@/components/portfolio/scenes/SceneBar";
import { WrittenScene } from "@/components/portfolio/scenes/WrittenScene";
import { getFeaturedProjectIndex, getProjectIndex } from "@/data/projects";
import { publications } from "@/data/research";
import { getPublishedPosts } from "@/lib/posts";

export const revalidate = 300;

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/**
 * "11 Jan 2026". Written out rather than left to `toLocaleDateString`, whose
 * result depends on the runtime's locale data — this page is prerendered, so
 * the build machine would otherwise decide how dates read in production.
 */
function formatDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/**
 * The homepage is a sequence of full-bleed scenes, not a reading column: the
 * name, the two sides of the work side by side, then experience, projects,
 * research, writing, and the way to get in touch.
 *
 * `.home-scenes` is what tells globals.css to drop the shell's reading
 * container and hide the shared navbar and footer — this page carries its own
 * thin bar and ends in its own footer. Every other route is untouched.
 */
export default async function Home() {
  const [posts, featured, allProjects] = await Promise.all([
    getPublishedPosts(),
    getFeaturedProjectIndex(),
    getProjectIndex(),
  ]);

  const articles = posts.filter((p) => p.type === "article");
  const written = articles.slice(0, 3).map((p) => ({
    date: formatDate(p.createdAt),
    title: p.title,
    href: `/blog/${p.slug}`,
  }));

  return (
    <div className="home-scenes">
      {/* The reveal animation hides its targets in CSS so a scene cannot flash
          in before the observer attaches. Without JS there is no observer, so
          the hidden state has to come back off. */}
      <noscript>
        <style>{`.reveal{opacity:1!important;transform:none!important}`}</style>
      </noscript>

      <RevealRoot>
        <SceneBar />
        <NameScene />
        <Diptych />
        <ExperienceScene />
        <BuiltScene entries={featured} total={allProjects.length} />
        <ResearchScene entries={publications.slice(0, 3)} />
        <WrittenScene entries={written} total={articles.length} />
        <ContactScene />
      </RevealRoot>
    </div>
  );
}
