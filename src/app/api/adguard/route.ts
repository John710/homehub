import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { fetchAdguardState, setAdguardProtection } from "@/lib/adguard";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";

/**
 * /api/adguard — the AdGuard Home widget's data and protection toggle.
 *
 * GET  ?connectionId=<id> — status, aggregate stats and recent blocked queries.
 * POST {connectionId, enabled} — turns filtering protection on or off.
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
        eq(integrationConnection.providerId, "adguard"),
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
    return NextResponse.json(await fetchAdguardState(conn));
  } catch (err) {
    console.warn({ err: err instanceof Error ? err.message : String(err) }, "adguard api failed");
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}

const postSchema = z.object({
  connectionId: z.string().trim().min(1).max(64),
  enabled: z.boolean(),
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
    await setAdguardProtection(conn, parsed.data.enabled);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.warn(
      { err: err instanceof Error ? err.message : String(err) },
      "adguard toggle failed",
    );
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}
