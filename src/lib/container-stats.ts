import { randomUUID } from "node:crypto";
import { and, desc, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { containerStat, integrationConnection, widget } from "@/db/schema";
import { containerStats } from "@/lib/docker-api";
import { AGENT_PROVIDER_ID } from "@/lib/infra";
import { safeJson } from "@/lib/tenant";

/** At most one write per this interval (dedup between the widget and the scheduler). */
export const MIN_STAT_INTERVAL_MS = 60_000;
/** How many latest points we return for the chart. */
const HISTORY_LIMIT = 60;

export interface StatPoint {
  cpuPercent: number;
  memPercent: number;
  at: number;
}

interface StatInput {
  cpuPercent: number;
  memUsed: number;
  memLimit: number;
  memPercent: number;
}

/** Writes a consumption point if the previous one is not too fresh. */
export function recordStat(connectionId: string, containerId: string, stats: StatInput): void {
  const last = db
    .select({ at: containerStat.sampledAt })
    .from(containerStat)
    .where(
      and(eq(containerStat.connectionId, connectionId), eq(containerStat.containerId, containerId)),
    )
    .orderBy(desc(containerStat.sampledAt))
    .limit(1)
    .get();
  if (last && Date.now() - last.at.getTime() < MIN_STAT_INTERVAL_MS) return;

  db.insert(containerStat)
    .values({
      id: randomUUID(),
      connectionId,
      containerId,
      cpuPercent: stats.cpuPercent,
      memUsed: stats.memUsed,
      memLimit: stats.memLimit,
      sampledAt: new Date(),
    })
    .run();
}

/** Latest points for the chart (old → new). */
export function loadHistory(connectionId: string, containerId: string): StatPoint[] {
  const rows = db
    .select()
    .from(containerStat)
    .where(
      and(eq(containerStat.connectionId, connectionId), eq(containerStat.containerId, containerId)),
    )
    .orderBy(desc(containerStat.sampledAt))
    .limit(HISTORY_LIMIT)
    .all();
  return rows.reverse().map((row) => ({
    cpuPercent: row.cpuPercent,
    memPercent: row.memLimit > 0 ? Math.round((row.memUsed / row.memLimit) * 1000) / 10 : 0,
    at: row.sampledAt.getTime(),
  }));
}

/** Background-captures consumption of containers referenced by "Container" widgets. */
export async function runContainerStatsChecks(): Promise<void> {
  const widgets = db.select().from(widget).where(eq(widget.type, "container")).all();
  if (widgets.length === 0) return;

  const connections = new Map(
    db
      .select()
      .from(integrationConnection)
      .where(
        or(
          eq(integrationConnection.providerId, "docker"),
          eq(integrationConnection.providerId, AGENT_PROVIDER_ID),
        ),
      )
      .all()
      .map((conn) => [conn.id, conn]),
  );

  for (const row of widgets) {
    const config = safeJson(row.configJson);
    const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";
    const conn = connections.get(connectionId);
    if (!conn) continue;

    const items = Array.isArray(config.items) ? config.items : [];
    const ids = items
      .map((it) => (it && typeof it === "object" ? (it as { id?: unknown }).id : undefined))
      .filter((id): id is string => typeof id === "string" && id.length > 0);

    for (const id of ids) {
      try {
        recordStat(connectionId, id, await containerStats(conn, id));
      } catch {
        // container is stopped or unavailable — skip
      }
    }
  }
}
