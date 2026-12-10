import { randomUUID } from "node:crypto";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { systemStat } from "@/db/schema";
import { type DiskUsage, readSystemMetrics } from "@/lib/system-metrics";

/** At most one write per this interval (dedup between the widget and the scheduler). */
const MIN_INTERVAL_MS = 60_000;
/** How many latest points we return for the chart. */
const HISTORY_LIMIT = 60;

/** One disk inside a history point. */
export interface DiskPoint {
  device: string;
  mount: string;
  percent: number;
}

export interface SystemPoint {
  cpuPercent: number;
  memPercent: number;
  disks: DiskPoint[];
  at: number;
}

function parseDisks(json: string, fallbackPercent: number): DiskPoint[] {
  try {
    const parsed = JSON.parse(json) as DiskPoint[];
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // A row written before the disks column existed (or a damaged one) falls through.
  }
  // Old rows kept only the root disk's percentage.
  return fallbackPercent ? [{ device: "", mount: "/", percent: fallbackPercent }] : [];
}

/** Writes a system metrics point if the previous one is not too fresh. */
export function recordSystemStat(sample: {
  cpuPercent: number;
  memPercent: number;
  disks: DiskUsage[];
}): void {
  const last = db
    .select({ at: systemStat.sampledAt })
    .from(systemStat)
    .orderBy(desc(systemStat.sampledAt))
    .limit(1)
    .get();
  if (last && Date.now() - last.at.getTime() < MIN_INTERVAL_MS) return;

  const root = sample.disks.find((disk) => disk.mount === "/") ?? sample.disks[0];
  db.insert(systemStat)
    .values({
      id: randomUUID(),
      cpuPercent: sample.cpuPercent,
      memPercent: sample.memPercent,
      diskPercent: root?.percent ?? 0,
      disksJson: JSON.stringify(
        sample.disks.map((disk) => ({
          device: disk.device,
          mount: disk.mount,
          percent: disk.percent,
        })),
      ),
      sampledAt: new Date(),
    })
    .run();
}

/** Latest points for the chart (old → new). */
export function loadSystemHistory(): SystemPoint[] {
  return db
    .select()
    .from(systemStat)
    .orderBy(desc(systemStat.sampledAt))
    .limit(HISTORY_LIMIT)
    .all()
    .reverse()
    .map((row) => ({
      cpuPercent: row.cpuPercent,
      memPercent: row.memPercent,
      disks: parseDisks(row.disksJson, row.diskPercent),
      at: row.sampledAt.getTime(),
    }));
}

/** Background-captures system metrics for history. */
export function sampleSystemStat(): void {
  const metrics = readSystemMetrics();
  recordSystemStat({
    cpuPercent: metrics.cpuPercent,
    memPercent: metrics.memPercent,
    disks: metrics.disks,
  });
}
