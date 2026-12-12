import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { fetchZerobyte } from "@/lib/zerobyte";

/** GET /api/zerobyte?connectionId=<id> — repositories with their recent backups. */
export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const connectionId = new URL(request.url).searchParams.get("connectionId") ?? "";
  if (!connectionId) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }
  const [conn] = await db
    .select()
    .from(integrationConnection)
    .where(
      and(
        eq(integrationConnection.id, connectionId),
        eq(integrationConnection.userId, session.user.id),
        eq(integrationConnection.providerId, "zerobyte"),
      ),
    )
    .limit(1);
  if (!conn) {
    return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
  }

  try {
    return NextResponse.json(await fetchZerobyte(conn));
  } catch (err) {
    console.warn({ err: err instanceof Error ? err.message : String(err) }, "zerobyte api failed");
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}
