// @vitest-environment node
// The scripted scenario (scripts/e2e/run.mjs) builds with Turbopack, which cannot
// follow a `node_modules` link that leaves the project. `outsideModulesLink` is
// how the runner tells that layout from a normal one; the runner itself is proven
// by running it in such a worktree.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { outsideModulesLink } from "../scripts/e2e/modules-link.mjs";

let scratch: string;
let root: string;
let elsewhere: string;

beforeEach(() => {
  // The real path, so a temp folder reached through a link (macOS /var) compares as the runner sees it.
  scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "modules-link-")));
  root = path.join(scratch, "project");
  elsewhere = path.join(scratch, "elsewhere", "node_modules");
  fs.mkdirSync(root, { recursive: true });
  fs.mkdirSync(elsewhere, { recursive: true });
  fs.writeFileSync(path.join(elsewhere, "marker.txt"), "kept");
});

afterEach(() => {
  // Unlink a link before the recursive removal, so the removal never reaches through it.
  for (const link of [path.join(root, "node_modules")]) {
    try {
      if (fs.lstatSync(link).isSymbolicLink()) fs.unlinkSync(link);
    } catch {
      // no such link
    }
  }
  fs.rmSync(scratch, { recursive: true, force: true });
});

describe("outsideModulesLink", () => {
  it("gives null for a real node_modules directory", () => {
    fs.mkdirSync(path.join(root, "node_modules"));
    expect(outsideModulesLink(root)).toBeNull();
  });

  it("gives null when node_modules is missing", () => {
    expect(outsideModulesLink(root)).toBeNull();
  });

  it("gives null for a link that stays inside the project", () => {
    const inside = path.join(root, "store", "modules");
    fs.mkdirSync(inside, { recursive: true });
    fs.symlinkSync(inside, path.join(root, "node_modules"), "junction");
    expect(outsideModulesLink(root)).toBeNull();
  });

  it("gives the target for a link to a directory outside the project", () => {
    fs.symlinkSync(elsewhere, path.join(root, "node_modules"), "junction");
    expect(outsideModulesLink(root)).toBe(elsewhere);
  });

  it("does not count a sibling folder whose name starts like the project's as inside", () => {
    const sibling = path.join(scratch, "project-other", "node_modules");
    fs.mkdirSync(sibling, { recursive: true });
    fs.symlinkSync(sibling, path.join(root, "node_modules"), "junction");
    expect(outsideModulesLink(root)).toBe(sibling);
  });

  it("leaves what the link points to alone", () => {
    fs.symlinkSync(elsewhere, path.join(root, "node_modules"), "junction");
    outsideModulesLink(root);
    expect(fs.readFileSync(path.join(elsewhere, "marker.txt"), "utf8")).toBe("kept");
  });
});
