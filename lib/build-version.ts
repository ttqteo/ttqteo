/** What the page currently on screen was built from. */
export const CURRENT_BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? "unknown";

/**
 * Whether `served` is a build other than the one this page loaded.
 *
 * `unknown` on either side means the build id never made it through — a
 * misconfigured env, or a route answering from somewhere unexpected. That is
 * not evidence of a new deploy, and prompting on it would nag on every check
 * forever, so it counts as "no".
 */
export function isNewerBuild(served: unknown, current = CURRENT_BUILD_ID): boolean {
  if (typeof served !== "string" || !served) return false;
  if (served === "unknown" || current === "unknown") return false;
  return served !== current;
}

/**
 * The id `next.config.ts` gives a build: the commit SHA on Vercel, else the
 * deployment's own id, else a timestamp, so local builds do not all look alike.
 *
 * `||`, not `??`: Vercel can set the SHA to an empty string. An empty build id
 * makes the router read every response as coming from another deploy, so it
 * drops the prefetched page and reloads the whole document on each link.
 */
export function resolveBuildId(
  env: Record<string, string | undefined>,
  now = Date.now(),
): string {
  return (
    env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ||
    env.VERCEL_DEPLOYMENT_ID ||
    `dev-${now.toString(36)}`
  );
}
