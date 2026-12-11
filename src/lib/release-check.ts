/**
 * HomeHub — the newest HomeHub release on GitHub, asked at most once every six hours.
 *
 * Shared by the footer's version line (/api/version) and the app-update notification
 * watcher, so both read one cached answer. A failed check (a panel on a home network
 * often has no way out) is retried after ten minutes; the callers decide what a null
 * latest means — usually: say nothing.
 */

import { APP_VERSION, REPOSITORY, versionFromRelease } from "@/lib/app-version";

/** How long a good answer is kept, and how long a failed one. */
const GOOD_ANSWER_MS = 6 * 60 * 60 * 1000;
const FAILED_ANSWER_MS = 10 * 60 * 1000;

/** GitHub answers in a moment; a page of the panel must not wait on it. */
const TIMEOUT_MS = 4000;

/** The newest release seen so far, and when it was seen. */
let lastCheck: { at: number; latest: string | null } | null = null;

/** The version of the newest release on GitHub, or null when GitHub could not be reached. */
async function fetchLatestVersion(): Promise<string | null> {
  try {
    const answer = await fetch(`https://api.github.com/repos/${REPOSITORY}/releases/latest`, {
      headers: {
        accept: "application/vnd.github+json",
        /** GitHub refuses a request that names no client. */
        "user-agent": `homehub/${APP_VERSION}`,
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!answer.ok) return null;

    return versionFromRelease(await answer.json());
  } catch {
    /** No way out, a proxy in the middle, a rate limit: the panel goes on without the news. */
    return null;
  }
}

/** The newest release version — from the shared cache when fresh enough. */
export async function fetchLatestReleaseVersion(): Promise<string | null> {
  const now = Date.now();
  const age = lastCheck === null ? Number.POSITIVE_INFINITY : now - lastCheck.at;
  /** A failed check is kept for the shorter while, so the panel asks again soon enough. */
  const kept = lastCheck?.latest ? GOOD_ANSWER_MS : FAILED_ANSWER_MS;

  if (age > kept) {
    lastCheck = { at: now, latest: await fetchLatestVersion() };
  }

  return lastCheck?.latest ?? null;
}
