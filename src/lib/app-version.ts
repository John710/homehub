/**
 * HomeHub — the version of this panel, and the release it is missing.
 *
 * The number is package.json's, read at build time, so the footer and the update check cannot drift
 * away from the release they belong to. The release helpers are pure and mirrored in the other apps
 * of the household (familee, finapp): a tag nobody can read is never an update.
 */

import pkg from "../../package.json";

/**
 * The version of this build, shown in the footer. Normally package.json's; CI passes the git
 * tag number (beta suffix included) as a build argument, so a beta image's footer says
 * "0.7.0-beta.1" instead of pretending to be the release.
 */
export const APP_VERSION: string = process.env.NEXT_PUBLIC_APP_VERSION || pkg.version;

/** The project the releases come from. A fork changes this line and its own name follows. */
export const REPOSITORY = "John710/homehub";

export const REPOSITORY_URL = `https://github.com/${REPOSITORY}`;

/** Where a reader reports a problem; the profile menu links to it. */
export const ISSUES_URL = `${REPOSITORY_URL}/issues`;

/** The page of the newest release, which GitHub keeps at this address. */
export const LATEST_RELEASE_URL = `${REPOSITORY_URL}/releases/latest`;

/**
 * The numbers of a version: "0.4.1" and "v0.4.1" both read as [0, 4, 1]. A tag that is not a plain
 * version — "nightly", "0.5.0-rc.1" — is null, and the caller decides what that means.
 */
export function parseVersion(text: string | null | undefined): number[] | null {
  if (typeof text !== "string") return null;

  const tag = text.trim().replace(/^v/i, "");
  // A prerelease suffix reads past to the release numbers ("0.7.0-beta.1" as 0.7.0).
  const core = tag.split("-")[0] ?? "";
  if (!/^\d+(\.\d+)*$/.test(core)) return null;

  return core.split(".").map(Number);
}

/**
 * Which of two versions is the later one: a negative number, zero or a positive one, as a
 * comparison answers — or null when either side is not a version at all. The parts are compared as
 * numbers, so 0.10.0 is newer than 0.9.9, and a version that stops early counts as zero-padded
 * ("0.4" is the same as "0.4.0").
 */
export function compareVersions(left: string, right: string): number | null {
  const mine = parseVersion(left);
  const theirs = parseVersion(right);
  if (!mine || !theirs) return null;

  const length = Math.max(mine.length, theirs.length);
  for (let part = 0; part < length; part += 1) {
    const a = mine[part] ?? 0;
    const b = theirs[part] ?? 0;
    if (a !== b) return a < b ? -1 : 1;
  }

  return 0;
}

/**
 * Whether a release is newer than this build. A tag nobody can read is never an update: the footer
 * would rather say nothing than send the reader after a release that does not exist.
 */
export function isNewer(candidate: string, current: string = APP_VERSION): boolean {
  const order = compareVersions(candidate, current);
  return order !== null && order > 0;
}

/** The version a GitHub release carries in its tag, or null when the answer is not one. */
export function versionFromRelease(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) return null;

  const tag = (payload as { tag_name?: unknown }).tag_name;
  if (typeof tag !== "string") return null;

  const version = tag.trim().replace(/^v/i, "");
  return parseVersion(version) ? version : null;
}
