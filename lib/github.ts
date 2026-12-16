/**
 * Star count of a public repo, cached for an hour. Unauthenticated GitHub API
 * calls are capped at 60 an hour per IP, so the cache is what keeps this under
 * the limit. Any failure returns null and the caller simply shows nothing.
 */
export async function getGithubStars(repo: string): Promise<number | null> {
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}`, {
      headers: { Accept: "application/vnd.github+json" },
      next: { revalidate: 3600 },
    });
    if (!res.ok) return null;
    const { stargazers_count } = (await res.json()) as { stargazers_count?: unknown };
    return typeof stargazers_count === "number" ? stargazers_count : null;
  } catch {
    return null;
  }
}
