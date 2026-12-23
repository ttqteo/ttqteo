import { GITHUB_URL, LINKEDIN_URL } from "@/data/contact";
import { SELF } from "@/data/research";
import { SITE_ORIGIN } from "@/lib/sitemap-entries";

const PERSON_ID = `${SITE_ORIGIN}/#person`;

/**
 * Who the site is about, for search engines: it ties the full name to the
 * handle and to the profiles elsewhere. Only facts the pages already show.
 */
export const personJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Person",
      "@id": PERSON_ID,
      name: SELF,
      alternateName: "ttqteo",
      url: `${SITE_ORIGIN}/`,
      jobTitle: "Backend engineer",
      worksFor: { "@type": "Organization", name: "MozoX Ltd." },
      affiliation: { "@type": "CollegeOrUniversity", name: "UIT-VNU" },
      knowsAbout: ["Software supply-chain security", "Distributed systems", "Real-time systems"],
      sameAs: [GITHUB_URL, LINKEDIN_URL],
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_ORIGIN}/#website`,
      url: `${SITE_ORIGIN}/`,
      name: "ttqteo",
      alternateName: SELF,
      author: { "@id": PERSON_ID },
    },
  ],
};
