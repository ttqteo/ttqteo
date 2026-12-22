import type { NextConfig } from "next";
import { resolveBuildId } from "./lib/build-version";

/**
 * Stamped once per build and handed to both sides: the browser bakes it into
 * the page it loaded, and /api/version reports the one the server is currently
 * running. A difference between them means a deploy happened under a tab that
 * is still open.
 */
const buildId = resolveBuildId(process.env);

const nextConfig: NextConfig = {
  /* config options here */
  generateBuildId: () => buildId,
  env: { NEXT_PUBLIC_BUILD_ID: buildId },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "img.freepik.com/**",
      },
    ],
  },
  experimental: {
    // Client-side router cache: how long a prefetched/visited route stays fresh
    // before a navigation re-fetches it. `static` matches the 5m ISR window.
    staleTimes: {
      dynamic: 30,
      static: 300,
    },
    // The repo sits on a hard disk, where reading and compacting a multi-GB
    // dev cache kept the disk saturated. Set back to true on an SSD.
    turbopackFileSystemCacheForDev: false,
  },
  // The Allow page must not be put in a frame: a page that frames it could
  // place its own button over Allow. `frame-ancestors` is the current form and
  // `X-Frame-Options` covers a browser that does not read it.
  async headers() {
    return [
      {
        source: "/oauth/consent",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
    ];
  },
  // /system-design was the live URL before series moved under /series/.
  // Permanent so existing links and search results follow to the new hub.
  async redirects() {
    return [
      // The series list and the lab left the menu: the series close /blog, and
      // the lab's one entry is a project.
      { source: "/series", destination: "/blog#series", permanent: true },
      { source: "/lab", destination: "/projects", permanent: true },
      {
        source: "/system-design",
        destination: "/series/system-design",
        permanent: true,
      },
      {
        source: "/system-design/:slug*",
        destination: "/series/system-design/:slug*",
        permanent: true,
      },
    ];
  },
  // if used turbopack
  // transpilePackages: ["next-mdx-remote"],
};

export default nextConfig;
