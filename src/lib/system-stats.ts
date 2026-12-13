import { randomUUID } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { systemStat } from "@/db/schema";
import { withDbLock } from "@/lib/db-lock";
import { checkLocalDisks } from "@/lib/notify-sources";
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

/** The metrics a point is built from (the local host or a remote one). */
export interface SystemSample {
  cpuPercent: number;
  memPercent: number;
  disks: DiskUsage[];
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

/** Writes a system metrics point if the previous one for this host is not too fresh. */
export async function recordSystemStat(connectionId: string, sample: SystemSample): Promise<void> {
  return withDbLock(`system-stat:${connectionId}`, async () => {
    const [last] = await db
      .select({ at: systemStat.sampledAt })
      .from(systemStat)
      .where(eq(systemStat.connectionId, connectionId))
      .orderBy(desc(systemStat.sampledAt))
      .limit(1);
    if (last && Date.now() - last.at.getTime() < MIN_INTERVAL_MS) return;

    const root = sample.disks.find((disk) => disk.mount === "/") ?? sample.disks[0];
    await db.insert(systemStat).values({
      id: randomUUID(),
      connectionId,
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
    });
  });
}

/** Latest points for a host's chart (old → new). */
export async function loadSystemHistory(connectionId = ""): Promise<SystemPoint[]> {
  const rows = await db
    .select()
    .from(systemStat)
    .where(eq(systemStat.connectionId, connectionId))
    .orderBy(desc(systemStat.sampledAt))
    .limit(HISTORY_LIMIT);
  return rows.reverse().map((row) => ({
    cpuPercent: row.cpuPercent,
    memPercent: row.memPercent,
    disks: parseDisks(row.disksJson, row.diskPercent),
    at: row.sampledAt.getTime(),
  }));
}

/** Background-captures the local host's metrics for history. */
export async function sampleSystemStat(): Promise<void> {
  const metrics = await readSystemMetrics();
  await recordSystemStat("", {
    cpuPercent: metrics.cpuPercent,
    memPercent: metrics.memPercent,
    disks: metrics.disks,
  });
  // A full local disk rings the administrators (latched in lib/notify-sources.ts).
  await checkLocalDisks(metrics.disks).catch(() => {});
}
