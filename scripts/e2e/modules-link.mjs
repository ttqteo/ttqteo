// Not under steps/, so the runner does not load this file as a step file.
//
//   import { outsideModulesLink } from "./modules-link.mjs";
//
// Turbopack panics ("Symlink [project]/node_modules is invalid, it points out of
// the filesystem root") when `next build` runs in a folder whose `node_modules`
// is a link to somewhere outside it, for example the junction an engine
// worktree gets into the main checkout on another drive. The runner asks this
// before it builds.
import fs from "node:fs";
import path from "node:path";

// Windows paths are not case sensitive: D:\Work and d:\work are one folder.
const fold = (p) => (process.platform === "win32" ? p.toLowerCase() : p);

function isInside(parent, child) {
  const relative = path.relative(fold(parent), fold(child));
  if (relative === "") return true;
  if (path.isAbsolute(relative)) return false; // another drive
  return relative !== ".." && !relative.startsWith(`..${path.sep}`);
}

/**
 * The resolved target of `<root>/node_modules` when that is a symbolic link or a
 * junction (`lstat` says so for both) whose real path is not inside `root`.
 * `null` for a real directory, for a link that stays inside `root`, and when
 * there is no `node_modules`.
 */
export function outsideModulesLink(root) {
  const link = path.join(root, "node_modules");
  let stat;
  try {
    stat = fs.lstatSync(link);
  } catch {
    return null;
  }
  if (!stat.isSymbolicLink()) return null;

  let target;
  try {
    target = fs.realpathSync(link);
  } catch {
    // A dangling link: read where it points, which is still outside or inside.
    target = path.resolve(path.dirname(link), fs.readlinkSync(link));
  }
  let realRoot;
  try {
    realRoot = fs.realpathSync(root);
  } catch {
    realRoot = path.resolve(root);
  }
  return isInside(realRoot, target) ? null : target;
}
