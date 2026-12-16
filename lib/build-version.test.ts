import { describe, expect, it } from "vitest";
import { isNewerBuild, resolveBuildId } from "./build-version";

describe("isNewerBuild", () => {
  it("is true only when the served build differs", () => {
    expect(isNewerBuild("b2", "b1")).toBe(true);
    expect(isNewerBuild("b1", "b1")).toBe(false);
  });

  it("treats a missing id on either side as no news", () => {
    // The id failing to reach one side is a configuration problem, and
    // prompting on it would nag on every check for the life of the tab.
    expect(isNewerBuild("unknown", "b1")).toBe(false);
    expect(isNewerBuild("b2", "unknown")).toBe(false);
  });

  it("ignores anything that is not a non-empty string", () => {
    expect(isNewerBuild(undefined, "b1")).toBe(false);
    expect(isNewerBuild(null, "b1")).toBe(false);
    expect(isNewerBuild("", "b1")).toBe(false);
    expect(isNewerBuild(42, "b1")).toBe(false);
  });
});

describe("resolveBuildId", () => {
  it("is the short commit SHA when the build has one", () => {
    expect(resolveBuildId({ VERCEL_GIT_COMMIT_SHA: "9198cbe06f4d667c80c3dd86" }, 0)).toBe(
      "9198cbe06f4d",
    );
  });

  it("falls back to the deployment when the SHA is set but empty", () => {
    expect(
      resolveBuildId({ VERCEL_GIT_COMMIT_SHA: "", VERCEL_DEPLOYMENT_ID: "dpl_abc" }, 0),
    ).toBe("dpl_abc");
  });

  it("is never empty, or every link becomes a full page load", () => {
    expect(resolveBuildId({}, 1000)).toBe("dev-rs");
    expect(resolveBuildId({ VERCEL_GIT_COMMIT_SHA: "", VERCEL_DEPLOYMENT_ID: "" }, 1000)).toBe(
      "dev-rs",
    );
  });
});
