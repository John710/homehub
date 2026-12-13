import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { fetchHostMetrics } from "@/lib/host-metrics";
import { AGENT_PROVIDER_ID } from "@/lib/infra";
import { readSystemMetrics } from "@/lib/system-metrics";
import { loadSystemHistory, recordSystemStat } from "@/lib/system-stats";

/** GET /api/system?connectionId= — host metrics and history (the local host by default). */
export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const connectionId = new URL(request.url).searchParams.get("connectionId") ?? "";

  if (connectionId) {
    const [conn] = await db
      .select()
      .from(integrationConnection)
      .where(
        and(
          eq(integrationConnection.id, connectionId),
          eq(integrationConnection.userId, session.user.id),
        ),
      )
      .limit(1);
    if (!conn || conn.providerId !== AGENT_PROVIDER_ID) {
      return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
    }

    try {
      const metrics = await fetchHostMetrics(conn);
      await recordSystemStat(connectionId, {
        cpuPercent: metrics.cpuPercent,
        memPercent: metrics.memPercent,
        disks: metrics.disks,
      });
      return NextResponse.json({ ...metrics, history: await loadSystemHistory(connectionId) });
    } catch {
      return NextResponse.json(await apiErrorBody("HOST_UNREACHABLE"), { status: 502 });
    }
  }

  const metrics = await readSystemMetrics();
  await recordSystemStat("", {
    cpuPercent: metrics.cpuPercent,
    memPercent: metrics.memPercent,
    disks: metrics.disks,
  });

  return NextResponse.json({ ...metrics, history: await loadSystemHistory("") });
}
