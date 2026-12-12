/**
 * HomeHub — an internet speed measurement against Cloudflare's edge, run server-side.
 *
 * The endpoints are the ones Cloudflare's own speedtest engine uses (`__down?bytes=N`
 * returns N bytes, `__up` accepts a payload of zeros): latency is the median of tiny
 * requests, throughput is measured adaptively — a 1 MB probe sizes a ~1.5 s follow-up
 * transfer per direction. No account or key is involved; the measurement runs from the
 * panel's own network position, which is exactly the home link it reports on.
 */

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { widget } from "@/db/schema";
import { httpRequest } from "@/lib/http";
import { SPEED_HISTORY_MAX, type StoredSpeedResult, speedResultsOf } from "@/lib/speedtest-history";

export interface SpeedtestResult {
  pingMs: number | null;
  downMbps: number | null;
  upMbps: number | null;
  provider: "cloudflare";
  at: number;
}

const BASE = "https://speed.cloudflare.com";
const MAX_TRANSFER_BYTES = 50_000_000;

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

async function timedBytes(url: string, body?: string): Promise<{ bytes: number; ms: number }> {
  const started = Date.now();
  const res = await httpRequest(url, {
    method: body ? "POST" : "GET",
    body,
    timeoutMs: 30_000,
    maxBytes: Math.max(1024 * 1024, body ? 1024 * 1024 : MAX_TRANSFER_BYTES + 1024),
  });
  if (res.status >= 400) {
    throw new Error(`speedtest endpoint HTTP ${res.status}`);
  }
  return { bytes: body ? Buffer.byteLength(body) : res.body.length, ms: Date.now() - started };
}

/** One throughput stage: bits per second over a transfer of `bytes`. */
async function stage(url: string, bytes: number, body?: string): Promise<number> {
  const { bytes: transferred, ms } = await timedBytes(url, body);
  return (transferred * 8) / Math.max(ms / 1000, 0.001);
}

/** Probe small, then size a ~1.5 s transfer from the estimate and measure that. */
async function measureDirection(kind: "down" | "up"): Promise<number> {
  const url = kind === "down" ? (n: number) => `${BASE}/__down?bytes=${n}` : () => `${BASE}/__up`;
  const bodyFor = (n: number) => (kind === "up" ? "0".repeat(n) : undefined);
  const first = await stage(url(1_000_000), 1_000_000, bodyFor(1_000_000));
  const sized = Math.round((first / 8) * 1.5);
  const bytes = Math.min(MAX_TRANSFER_BYTES, Math.max(1_000_000, sized));
  if (bytes === 1_000_000) return first;
  return stage(url(bytes), bytes, bodyFor(bytes));
}

/** A full measurement: latency median, then download and upload throughput. */
export async function measureSpeed(): Promise<SpeedtestResult> {
  const pings: number[] = [];
  for (let i = 0; i < 3; i++) {
    const { ms } = await timedBytes(`${BASE}/__down?bytes=0`);
    pings.push(ms);
  }
  const downBps = await measureDirection("down");
  const upBps = await measureDirection("up");
  return {
    pingMs: median(pings),
    downMbps: downBps / 1_000_000,
    upMbps: upBps / 1_000_000,
    provider: "cloudflare",
    at: Date.now(),
  };
}

// ── History in the widget config + the scheduled runner ───────────────────────────────────────
// (The pure history reading lives in speedtest-history.ts.)

/** Appends one measurement to a widget's stored history (and its lastResult). */
export async function appendSpeedResult(
  widgetId: string,
  result: SpeedtestResult,
): Promise<StoredSpeedResult[]> {
  const [row] = await db
    .select({ configJson: widget.configJson })
    .from(widget)
    .where(eq(widget.id, widgetId))
    .limit(1);
  if (!row) return [];
  let config: Record<string, unknown> = {};
  try {
    config = JSON.parse(row.configJson || "{}") as Record<string, unknown>;
  } catch {
    config = {};
  }
  const entry: StoredSpeedResult = {
    pingMs: result.pingMs,
    downMbps: result.downMbps,
    upMbps: result.upMbps,
    at: result.at,
  };
  const results = [...speedResultsOf(config), entry].slice(-SPEED_HISTORY_MAX);
  config.results = results;
  config.lastResult = entry;
  await db
    .update(widget)
    .set({ configJson: JSON.stringify(config), updatedAt: new Date() })
    .where(eq(widget.id, widgetId));
  return results;
}

let scheduledRunning = false;

/** Scheduler entry: measures every speedtest widget whose interval has elapsed. */
export async function runScheduledSpeedtests(): Promise<void> {
  if (scheduledRunning) return;
  scheduledRunning = true;
  try {
    const rows = await db
      .select({ id: widget.id, configJson: widget.configJson })
      .from(widget)
      .where(eq(widget.type, "speedtest"));
    for (const row of rows) {
      let config: Record<string, unknown> = {};
      try {
        config = JSON.parse(row.configJson || "{}") as Record<string, unknown>;
      } catch {
        continue;
      }
      const interval = typeof config.intervalMinutes === "number" ? config.intervalMinutes : 0;
      if (interval <= 0) continue;
      const results = speedResultsOf(config);
      const lastAt = results[results.length - 1]?.at ?? 0;
      if (Date.now() - lastAt < interval * 60_000) continue;
      try {
        const result = await measureSpeed();
        await appendSpeedResult(row.id, result);
      } catch {
        // The next tick retries.
      }
    }
  } finally {
    scheduledRunning = false;
  }
}
