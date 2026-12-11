import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { connectionJson } from "@/lib/connection-http";

/**
 * GET /api/homeassistant/history?connectionId=<id>&entityId=<id>&hours=24
 * GET /api/homeassistant/history?connectionId=<id>&ids=<a,b,…>&hours=24
 *
 * The recent states of one entity (the chart of a single sensor), or of several at once (the
 * mini-charts of a list widget, answered as { series: { entityId: points } }). Home Assistant
 * keeps this history itself (the recorder), so nothing has to be sampled and stored here.
 */

const HA_PROVIDER_ID = "homeassistant";
/** How many points the chart draws; the period is averaged into that many buckets. */
const MAX_POINTS = 60;
/** The most entities one batch answer may carry. */
const MAX_IDS = 16;

interface RawHistoryEntry {
  state?: string;
  last_changed?: string;
  last_updated?: string;
}

interface SampledPoint {
  at: number;
  value: number;
}

/** Averages a recorder series into a fixed number of buckets, carrying the last value over gaps. */
function sample(entries: RawHistoryEntry[]): SampledPoint[] {
  const points = entries
    .map((entry) => ({
      at: Date.parse(entry.last_changed ?? entry.last_updated ?? "") || 0,
      value: Number(entry.state),
    }))
    .filter((point) => point.at > 0 && Number.isFinite(point.value));
  if (points.length === 0) return [];

  // The period is averaged into a fixed number of buckets: a raw recorder series is far too
  // jagged for a small card (a sensor may change every second), and averaging keeps the shape
  // while removing the spikes.
  const first = points[0].at;
  const last = points[points.length - 1].at;
  const span = Math.max(1, last - first);
  const buckets = Math.min(MAX_POINTS, points.length);
  const sums = new Array<number>(buckets).fill(0);
  const counts = new Array<number>(buckets).fill(0);
  for (const point of points) {
    const index = Math.min(buckets - 1, Math.floor(((point.at - first) / span) * buckets));
    sums[index] += point.value;
    counts[index] += 1;
  }

  const sampled: SampledPoint[] = [];
  let previous = points[0].value;
  for (let index = 0; index < buckets; index++) {
    // An empty bucket (a gap in the history) carries the previous average instead of a zero.
    const value = counts[index] > 0 ? sums[index] / counts[index] : previous;
    previous = value;
    sampled.push({
      at: Math.round(first + (span * (index + 0.5)) / buckets),
      value: Math.round(value * 100) / 100,
    });
  }
  return sampled;
}

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const url = new URL(request.url);
  const connectionId = url.searchParams.get("connectionId") ?? "";
  const batch = (url.searchParams.get("ids") ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
    .slice(0, MAX_IDS);
  const entityId = url.searchParams.get("entityId") ?? "";
  if (!connectionId || (!entityId && batch.length === 0)) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }
  const hours = Math.min(168, Math.max(1, Number(url.searchParams.get("hours") ?? 24) || 24));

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
  if (!conn || conn.providerId !== HA_PROVIDER_ID) {
    return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
  }

  const start = new Date(Date.now() - hours * 3600_000).toISOString();
  const loadOne = async (id: string): Promise<SampledPoint[]> => {
    const path = `/api/history/period/${encodeURIComponent(start)}?filter_entity_id=${encodeURIComponent(
      id,
    )}&no_attributes`;
    const answer = await connectionJson<RawHistoryEntry[][]>(conn, path, "GET", 2 * 1024 * 1024);
    return sample(Array.isArray(answer) ? (answer[0] ?? []) : []);
  };

  try {
    if (batch.length > 0) {
      const series: Record<string, SampledPoint[]> = {};
      for (const id of batch) {
        series[id] = await loadOne(id);
      }
      return NextResponse.json({ series });
    }
    return NextResponse.json({ points: await loadOne(entityId) });
  } catch {
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}
