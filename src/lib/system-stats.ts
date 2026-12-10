import { randomUUID } from "node:crypto";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { systemStat } from "@/db/schema";
import { readSystemMetrics } from "@/lib/system-metrics";

/** Не чаще одной записи в этот интервал (дедуп между виджетом и планировщиком). */
const MIN_INTERVAL_MS = 60_000;
/** Сколько последних точек отдаём для графика. */
const HISTORY_LIMIT = 60;

export interface SystemPoint {
  cpuPercent: number;
  memPercent: number;
  diskPercent: number;
  at: number;
}

/** Записывает точку системных показателей, если прошлая не слишком свежая. */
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

/** Последние точки для графика (старые → новые). */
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

/** Фоново снимает системные показатели для истории. */
export function sampleSystemStat(): void {
  const metrics = readSystemMetrics();
  recordSystemStat({
    cpuPercent: metrics.cpuPercent,
    memPercent: metrics.memPercent,
    diskPercent: metrics.diskPercent,
  });
}
