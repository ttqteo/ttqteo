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
import { displayDate } from "@/lib/display-date";
import { GUIDE_SERIES, flattenChapters, groupChapters } from "@/lib/guides";
import { personJsonLd } from "@/lib/person-json-ld";
import { getPublishedPosts } from "@/lib/posts";
import type { Metadata } from "next";

export const metadata: Metadata = {
  // The full name, so a search for it can find the site.
  title: { absolute: "Tran Tu Quang (ttqteo)" },
  alternates: { canonical: "/" },
};

export const revalidate = 300;

/**
 * The homepage is a sequence of full-bleed scenes, not a reading column: the
 * name, the two sides of the work side by side, then research, experience,
 * projects, writing, and the way to get in touch.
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
    date: displayDate(p.createdAt),
    title: p.title,
    href: `/blog/${p.slug}`,
  }));

  const series = GUIDE_SERIES.filter((s) => flattenChapters(groupChapters(posts, s)).length > 0);

  return (
    <div className="home-scenes">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(personJsonLd).replace(/</g, "\\u003c"),
        }}
      />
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
        <ResearchScene entries={publications.slice(0, 3)} />
        <ExperienceScene />
        <BuiltScene entries={featured} total={allProjects.length} />
        <WrittenScene entries={written} total={articles.length} series={series} />
        <ContactScene />
      </RevealRoot>
    </div>
  );
}
