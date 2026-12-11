import { apiErrorBody } from "@/i18n/server-messages";
/**
 * GET /api/version — the version of this panel, and the newest release on GitHub.
 *
 * The footer asks this whenever a page is opened, so the answer is kept in memory
 * (lib/release-check.ts): GitHub itself is asked at most once every six hours. The
 * answer never carries an error: a panel without internet simply has nothing to
 * announce, and no page waits on GitHub. The caller must be signed in, like every
 * other route of the panel.
 */

import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { APP_VERSION, isNewer } from "@/lib/app-version";
import { auth } from "@/lib/auth";
import { fetchLatestReleaseVersion } from "@/lib/release-check";

/** The version must be read per request; nothing here may be cached at build time. */
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const latest = await fetchLatestReleaseVersion();

  return NextResponse.json({
    current: APP_VERSION,
    latest,
    updateAvailable: latest !== null && isNewer(latest, APP_VERSION),
  });
}
