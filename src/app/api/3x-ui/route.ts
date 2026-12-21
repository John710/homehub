import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { fetchXuiInbounds, fetchXuiStatus } from "@/lib/three-x-ui";

/**
 * GET /api/3x-ui?connectionId=<id> — the panel's server snapshot and inbounds.
 * The panel credentials/token stay in the connection; only the normalized data goes out.
 */
export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const params = new URL(request.url).searchParams;
  const connectionId = params.get("connectionId") ?? "";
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
        eq(integrationConnection.providerId, "3x-ui"),
      ),
    )
    .limit(1);
  if (!conn) {
    return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
  }

  try {
    if (params.get("kind") === "status") {
      return NextResponse.json({ status: await fetchXuiStatus(conn) });
    }
    const [status, inbounds] = await Promise.all([fetchXuiStatus(conn), fetchXuiInbounds(conn)]);
    return NextResponse.json({ status, inbounds });
  } catch {
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}
