import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { auth } from "@/lib/auth";
import { connectionJson } from "@/lib/connection-http";

/**
 * GET /api/homeassistant/history?connectionId=<id>&entityId=<id>&hours=24
 *
 * The recent states of one entity, for the chart of a single sensor. Home Assistant keeps this
 * history itself (the recorder), so nothing has to be sampled and stored here.
 */

const HA_PROVIDER_ID = "homeassistant";
/** The most points the chart draws; a longer period is thinned out. */
const MAX_POINTS = 80;

interface RawHistoryEntry {
  state?: string;
  last_changed?: string;
  last_updated?: string;
}

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const url = new URL(request.url);
  const connectionId = url.searchParams.get("connectionId") ?? "";
  const entityId = url.searchParams.get("entityId") ?? "";
  if (!connectionId || !entityId) {
    return NextResponse.json({ error: "VALIDATION" }, { status: 400 });
  }
  const hours = Math.min(168, Math.max(1, Number(url.searchParams.get("hours") ?? 24) || 24));

  const conn = db
    .select()
    .from(integrationConnection)
    .where(
      and(
        eq(integrationConnection.id, connectionId),
        eq(integrationConnection.userId, session.user.id),
      ),
    )
    .get();
  if (!conn || conn.providerId !== HA_PROVIDER_ID) {
    return NextResponse.json({ error: "CONNECTION_NOT_FOUND" }, { status: 404 });
  }

  const start = new Date(Date.now() - hours * 3600_000).toISOString();
  const path = `/api/history/period/${encodeURIComponent(start)}?filter_entity_id=${encodeURIComponent(
    entityId,
  )}&no_attributes`;

  try {
    const answer = await connectionJson<RawHistoryEntry[][]>(conn, path, "GET", 2 * 1024 * 1024);
    const entries = Array.isArray(answer) ? (answer[0] ?? []) : [];
    const points = entries
      .map((entry) => ({
        at: Date.parse(entry.last_changed ?? entry.last_updated ?? "") || 0,
        value: Number(entry.state),
      }))
      .filter((point) => point.at > 0 && Number.isFinite(point.value));

    const step = Math.max(1, Math.ceil(points.length / MAX_POINTS));
    const sampled = points.filter((_, index) => index % step === 0);
    return NextResponse.json({ points: sampled });
  } catch {
    return NextResponse.json({ error: "UNAVAILABLE" }, { status: 502 });
  }
}
