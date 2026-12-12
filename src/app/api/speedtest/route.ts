import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { measureSpeed } from "@/lib/speedtest";

/**
 * POST /api/speedtest — runs one measurement on this server's uplink (takes a few seconds)
 * and answers {pingMs, downMbps, upMbps, provider, at}. Signed-in callers only: a run moves
 * tens of megabytes through the home connection, so it must never be anonymous.
 */
export async function POST() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  try {
    const result = await measureSpeed();
    return NextResponse.json(result);
  } catch (err) {
    console.warn({ err: err instanceof Error ? err.message : String(err) }, "speedtest failed");
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}
