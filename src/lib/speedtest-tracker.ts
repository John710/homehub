/**
 * HomeHub — the Speedtest Tracker client for the widget (https://docs.speedtest-tracker.dev).
 *
 * The widget no longer measures anything itself: the tracker service runs the Ookla
 * speedtests (on its own schedule) and HomeHub only reads them back — GET /api/v1/results
 * (newest first) and POST /api/v1/speedtests/run for the manual button. Auth is a Sanctum
 * bearer token ("Read Results" / "Run Speedtest" abilities); v1 download/upload are
 * bytes/sec, converted to Mbps here.
 */

import type { integrationConnection } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { httpRequest } from "@/lib/http";

type ConnectionRow = typeof integrationConnection.$inferSelect;

export interface TrackerResult {
  id: number;
  pingMs: number | null;
  downMbps: number | null;
  upMbps: number | null;
  /** Epoch ms of the run (0 when the payload carried no usable timestamp). */
  at: number;
  status: string;
  serverName: string;
}

function recordOf(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function strOf(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value) return value;
  }
  return "";
}

function numOf(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Bytes/sec → Mbps (null stays null). */
function mbpsOf(value: unknown): number | null {
  const n = numOf(value);
  return n === null ? null : (n * 8) / 1_000_000;
}

/** Bits/sec → Mbps (the *_bits fields the resource derives when bytes are absent). */
function mbpsFromBits(value: unknown): number | null {
  const n = numOf(value);
  return n === null ? null : n / 1_000_000;
}

/** Laravel timestamps ("2026-12-12 08:56:32", no zone) parse as UTC here. */
function epochOf(value: unknown): number {
  if (typeof value !== "string" || !value) return 0;
  const parsed = Date.parse(value.includes("T") ? value : `${value.replace(" ", "T")}Z`);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** Pure: a v1 results answer ({data: [...]}, a bare array, or one result) → normalized rows. */
export function normalizeTrackerResults(raw: unknown): TrackerResult[] {
  const root = recordOf(raw);
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(root.data)
      ? (root.data as unknown[])
      : root.data && typeof root.data === "object"
        ? [root.data]
        : [];
  const out: TrackerResult[] = [];
  for (const entry of list) {
    const row = recordOf(entry);
    const id = numOf(row.id) ?? 0;
    if (!id) continue;
    out.push({
      id,
      pingMs: numOf(row.ping),
      downMbps: mbpsOf(row.download) ?? mbpsFromBits(row.download_bits),
      upMbps: mbpsOf(row.upload) ?? mbpsFromBits(row.upload_bits),
      at: epochOf(row.created_at ?? row.createdAt),
      status: strOf(row, "status"),
      serverName: strOf(recordOf(recordOf(row.data).server), "name") || strOf(row, "server_name"),
    });
  }
  return out;
}

function targetUrl(conn: ConnectionRow, path: string, query?: Record<string, string>): string {
  const url = new URL(conn.baseUrl);
  const basePath = url.pathname.replace(/\/$/, "");
  url.pathname = `${basePath}${path}`;
  url.search = "";
  for (const [key, value] of Object.entries(query ?? {})) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

function authHeaders(conn: ConnectionRow): Record<string, string> {
  const secret = conn.secretBlob ? decryptSecret(conn.secretBlob).trim() : "";
  return {
    accept: "application/json",
    ...(secret ? { authorization: `Bearer ${secret}` } : {}),
  };
}

function extraOf(conn: ConnectionRow): Record<string, unknown> {
  try {
    return recordOf(JSON.parse(conn.extraJson || "{}") as unknown);
  } catch {
    return {};
  }
}

/**
 * The newest completed results (the tracker returns newest first; this keeps that order).
 * The filtered query is tried first and retried plainly for older tracker versions.
 */
export async function fetchSpeedtestTrackerResults(
  conn: ConnectionRow,
  limit = 30,
): Promise<TrackerResult[]> {
  const extra = extraOf(conn);
  const get = async (query?: Record<string, string>) => {
    const res = await httpRequest(targetUrl(conn, "/api/v1/results", query), {
      headers: authHeaders(conn),
      timeoutMs: 10000,
      maxBytes: 4 * 1024 * 1024,
      insecureTls: extra.allowInsecureTls === true,
    });
    if (res.status >= 400) {
      throw new Error(`Speedtest Tracker HTTP ${res.status} /api/v1/results`);
    }
    return JSON.parse(res.text || "{}") as unknown;
  };
  let raw: unknown;
  try {
    raw = await get({
      "page[size]": String(limit),
      "filter[status]": "completed",
      sort: "-created_at",
    });
  } catch (error) {
    if (!(error instanceof Error) || !/HTTP (400|422)\b/.test(error.message)) throw error;
    raw = await get({ "page[size]": String(limit) });
  }
  const results = normalizeTrackerResults(raw)
    .filter((r) => r.status === "completed")
    .sort((a, b) => b.at - a.at || b.id - a.id);
  return results.slice(0, limit);
}

/** Queues one Ookla speedtest run in the tracker (needs the "Run Speedtest" ability). */
export async function runSpeedtestTracker(conn: ConnectionRow): Promise<void> {
  const extra = extraOf(conn);
  const res = await httpRequest(targetUrl(conn, "/api/v1/speedtests/run"), {
    method: "POST",
    headers: { ...authHeaders(conn), "content-type": "application/json" },
    body: "{}",
    timeoutMs: 10000,
    maxBytes: 1024 * 1024,
    insecureTls: extra.allowInsecureTls === true,
  });
  if (res.status >= 400) {
    throw new Error(`Speedtest Tracker HTTP ${res.status} /api/v1/speedtests/run`);
  }
}
