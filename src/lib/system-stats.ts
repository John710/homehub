import { randomUUID } from "node:crypto";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { systemStat } from "@/db/schema";
import { readSystemMetrics } from "@/lib/system-metrics";

/** At most one write per this interval (dedup between the widget and the scheduler). */
const MIN_INTERVAL_MS = 60_000;
/** How many latest points we return for the chart. */
const HISTORY_LIMIT = 60;

export interface SystemPoint {
  cpuPercent: number;
  memPercent: number;
  diskPercent: number;
  at: number;
}

/** Writes a system metrics point if the previous one is not too fresh. */
export function recordSystemStat(sample: {
  cpuPercent: number;
  memPercent: number;
  diskPercent: number;
}): void {
  const last = db
    .select({ at: systemStat.sampledAt })
    .from(systemStat)
    .orderBy(desc(systemStat.sampledAt))
    .limit(1)
    .get();
  if (last && Date.now() - last.at.getTime() < MIN_INTERVAL_MS) return;

  db.insert(systemStat)
    .values({
      id: randomUUID(),
      cpuPercent: sample.cpuPercent,
      memPercent: sample.memPercent,
      diskPercent: sample.diskPercent,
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
      diskPercent: row.diskPercent,
      at: row.sampledAt.getTime(),
    }));
}

/** Background-captures system metrics for history. */
export function sampleSystemStat(): void {
  const metrics = readSystemMetrics();
  recordSystemStat({
    cpuPercent: metrics.cpuPercent,
    memPercent: metrics.memPercent,
    diskPercent: metrics.diskPercent,
  });
}
