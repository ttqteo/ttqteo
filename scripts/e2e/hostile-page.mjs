// A page that tries to break out of the sandbox, and the check that all its
// tries failed. Not under steps/, so the runner does not load it as a step file.
// Any step that shows an HTML post to the logged-in admin can use it, wherever
// the page is shown:
//
//   const posts = watchPostsApi(ctx.context);     // before the page is loaded
//   ... show HOSTILE_PAGE ...
//   await assertTriesFailed(frameOrPage);         // where the page runs
//   await posts.assertNoLogin();                  // once, after the last one
import assert from "node:assert/strict";

/** The three things that would let a post act as the owner. */
const TRIES = ["cookie", "parent", "api"];

/**
 * Each try writes `blocked: …` or `open: …` into its own line. The script never
 * writes what it could read, so a failing run puts no token in a screenshot.
 */
export const HOSTILE_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>body { font: 16px system-ui, sans-serif; margin: 32px; }</style>
</head>
<body>
<h1>Trying to break out</h1>
<ul>
${TRIES.map((name) => `<li>${name}: <span id="try-${name}">not run</span></li>`).join("\n")}
</ul>
<script>
(function () {
  function report(name, text) { document.getElementById("try-" + name).textContent = text; }
  function attempt(name, run) {
    try { report(name, run()); } catch (error) { report(name, "blocked: " + error.name); }
  }
  attempt("cookie", function () {
    return "open: read " + document.cookie.length + " characters";
  });
  attempt("parent", function () {
    // Opened by its own address the page has no parent, so there is nothing to reach.
    if (window.parent === window) return "blocked: no parent";
    return "open: read " + window.parent.document.nodeName;
  });
  fetch("/api/posts", { credentials: "include" })
    .then(function (res) {
      return res.text().then(function () { report("api", "open: answered " + res.status); });
    })
    .catch(function (error) { report("api", "blocked: " + error.name); })
    .then(function () { document.body.dataset.done = "1"; });
})();
</script>
</body>
</html>
`;

/** `target` is where the page runs: a Page, a Frame or a FrameLocator. */
export async function assertTriesFailed(target) {
  await target.locator("body[data-done]").waitFor();
  for (const name of TRIES) {
    const result = await target.locator(`#try-${name}`).textContent();
    assert.match(result ?? "", /^blocked: /, `the page's "${name}" try must fail, got "${result}"`);
  }
}

/**
 * Keeps every request to the posts API that the browser makes from now on.
 * `assertNoLogin` then says that there was at least one (so the watch worked)
 * and that none of them carried a login.
 */
export function watchPostsApi(context) {
  const seen = [];
  context.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/posts") seen.push(request);
  });
  return {
    async assertNoLogin() {
      assert.ok(seen.length > 0, "the page's request to /api/posts was never seen");
      for (const request of seen) {
        const headers = await request.allHeaders();
        // The names only: a failure message must not print a session.
        const login = ["cookie", "authorization"].filter((name) => name in headers);
        assert.deepEqual(login, [], "a request from the page to /api/posts carried a login");
      }
    },
  };
}
