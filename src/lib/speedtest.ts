/** Bounded HTTP measurements share one uplink lease across manual jobs and schedulers. */
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { widget } from "@/db/schema";
import { acquireDbLock, withDbLock } from "@/lib/db-lock";
import { httpRequest } from "@/lib/http";
import { type SpeedSelection, speedSelectionSchema } from "@/lib/speedtest-config";
import { SPEED_HISTORY_MAX, type StoredSpeedResult, speedResultsOf } from "@/lib/speedtest-history";
import { probeSpeedServer, resolveSpeedServer, type SpeedServer } from "@/lib/speedtest-providers";

export interface SpeedtestResult extends StoredSpeedResult {
  provider: "cloudflare" | "librespeed";
  serverId: string;
  serverName: string;
  serverUrl: string;
}
const MIB = 1024 * 1024;
const MAX_TRANSFER_BYTES = 50 * MIB;

async function measureDirection(
  server: SpeedServer,
  provider: string,
  upload: boolean,
): Promise<number> {
  async function stage(bytes: number) {
    const url = new URL(upload ? server.uploadUrl : server.downloadUrl);
    url.searchParams.set("r", String(Date.now()));
    if (!upload)
      url.searchParams.set(
        provider === "librespeed" ? "ckSize" : "bytes",
        String(provider === "librespeed" ? Math.ceil(bytes / MIB) : bytes),
      );
    const payload = upload ? randomBytes(bytes) : undefined;
    const start = performance.now();
    const res = await httpRequest(url.toString(), {
      method: upload ? "POST" : "GET",
      body: payload,
      headers: {
        "content-type": "application/octet-stream",
        "accept-encoding": "identity",
        "cache-control": "no-cache",
      },
      timeoutMs: 30_000,
      maxBytes: upload ? MIB : MAX_TRANSFER_BYTES + 1024,
      maxRedirects: 0,
    });
    if (
      res.status < 200 ||
      res.status >= 300 ||
      (res.body.length > 0 && res.headers.get("content-type")?.includes("text/html"))
    )
      throw new Error("Invalid speed measurement response");
    if (!upload && res.body.length < bytes * 0.9)
      throw new Error("Speed server returned too little measurement data");
    return (
      ((upload ? bytes : res.body.length) * 8) / Math.max((performance.now() - start) / 1000, 0.001)
    );
  }
  const first = await stage(MIB);
  const sized = Math.min(
    MAX_TRANSFER_BYTES,
    Math.max(MIB, Math.ceil(((first / 8) * 1.5) / MIB) * MIB),
  );
  return sized === MIB ? first : stage(sized);
}

export async function measureSpeed(config: SpeedSelection = {}): Promise<SpeedtestResult> {
  const selection = speedSelectionSchema.parse(config);
  const release = await acquireDbLock("speedtest-uplink", 0);
  try {
    const provider = selection.provider ?? "cloudflare";
    const server = await resolveSpeedServer(selection);
    const pings: number[] = [];
    for (let i = 0; i < 3; i++) pings.push(await probeSpeedServer(server));
    pings.sort((a, b) => a - b);
    const downMbps = (await measureDirection(server, provider, false)) / 1_000_000;
    const upMbps = (await measureDirection(server, provider, true)) / 1_000_000;
    return {
      pingMs: pings[1],
      downMbps,
      upMbps,
      provider,
      serverId: server.id,
      serverName: server.name,
      serverUrl: server.url,
      at: Date.now(),
    };
  } finally {
    await release();
  }
}

// ── History in the widget config + the scheduled runner ───────────────────────────────────────
// (The pure history reading lives in speedtest-history.ts.)

/** Appends one measurement to a widget's stored history (and its lastResult). */
export async function appendSpeedResult(
  widgetId: string,
  result: SpeedtestResult,
): Promise<StoredSpeedResult[]> {
  return withDbLock(`widget-config:${widgetId}`, async () => {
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
      provider: result.provider,
      serverId: result.serverId,
      serverName: result.serverName,
      serverUrl: result.serverUrl,
    };
    const results = [...speedResultsOf(config), entry].slice(-SPEED_HISTORY_MAX);
    config.results = results;
    config.lastResult = entry;
    await db
      .update(widget)
      .set({ configJson: JSON.stringify(config), updatedAt: new Date() })
      .where(eq(widget.id, widgetId));
    return results;
  });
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
        const result = await measureSpeed(speedSelectionSchema.parse(config));
        await appendSpeedResult(row.id, result);
      } catch {
        // The next tick retries.
      }
    }
  } finally {
    scheduledRunning = false;
  }
}
