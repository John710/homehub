import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { fetchSpeedtestTrackerResults, runSpeedtestTracker } from "@/lib/speedtest-tracker";

/**
 * /api/speedtest-tracker — the Speedtest widget's data source.
 *
 * GET  ?connectionId=<id> — the tracker's newest completed results (newest first).
 * POST {connectionId} — queues one speedtest run in the tracker.
 */

type ConnectionRow = typeof integrationConnection.$inferSelect;

async function loadConnection(connectionId: string, userId: string): Promise<ConnectionRow | null> {
  const [conn] = await db
    .select()
    .from(integrationConnection)
    .where(
      and(
        eq(integrationConnection.id, connectionId),
        eq(integrationConnection.userId, userId),
        eq(integrationConnection.providerId, "speedtest-tracker"),
      ),
    )
    .limit(1);
  return conn ?? null;
}

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const connectionId = new URL(request.url).searchParams.get("connectionId") ?? "";
  if (!connectionId) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }
  const conn = await loadConnection(connectionId, session.user.id);
  if (!conn) {
    return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
  }

  try {
    return NextResponse.json({ results: await fetchSpeedtestTrackerResults(conn) });
  } catch (err) {
    console.warn(
      { err: err instanceof Error ? err.message : String(err) },
      "speedtest-tracker api failed",
    );
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}

const postSchema = z.object({
  connectionId: z.string().trim().min(1).max(64),
});

export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const parsed = postSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }
  const conn = await loadConnection(parsed.data.connectionId, session.user.id);
  if (!conn) {
    return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
  }

  try {
    await runSpeedtestTracker(conn);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn({ err: message }, "speedtest-tracker run failed");
    const code = /HTTP 403/.test(message) ? "FORBIDDEN" : "UNAVAILABLE";
    return NextResponse.json(await apiErrorBody(code), {
      status: code === "FORBIDDEN" ? 403 : 502,
    });
  }
}
