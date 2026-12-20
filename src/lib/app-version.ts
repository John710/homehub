/**
 * HomeHub — the version of this panel, and the release it is missing.
 *
 * The number is package.json's, read at build time, so the footer and the update check cannot drift
 * away from the release they belong to. The release helpers are pure and mirrored in the other apps
 * of the household (familee, finapp): a tag nobody can read is never an update.
 */

import { compareVersions } from "@/lib/release-version";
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

export function isNewer(candidate: string, current: string = APP_VERSION): boolean {
  const order = compareVersions(candidate, current);
  return order !== null && order > 0;
}
