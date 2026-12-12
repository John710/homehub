import { randomUUID } from "node:crypto";
import { and, desc, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { containerStat, integrationConnection } from "@/db/schema";
import { withDbLock } from "@/lib/db-lock";
import { containerStats } from "@/lib/docker-api";
import { AGENT_PROVIDER_ID } from "@/lib/infra";
import { ownedContainerWidgets, safeJson } from "@/lib/tenant";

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
export async function recordStat(
  connectionId: string,
  containerId: string,
  stats: StatInput,
): Promise<void> {
  return withDbLock(`container-stat:${connectionId}:${containerId}`, async () => {
    const [last] = await db
      .select({ at: containerStat.sampledAt })
      .from(containerStat)
      .where(
        and(
          eq(containerStat.connectionId, connectionId),
          eq(containerStat.containerId, containerId),
        ),
      )
      .orderBy(desc(containerStat.sampledAt))
      .limit(1);
    if (last && Date.now() - last.at.getTime() < MIN_STAT_INTERVAL_MS) return;

    await db.insert(containerStat).values({
      id: randomUUID(),
      connectionId,
      containerId,
      cpuPercent: stats.cpuPercent,
      memUsed: stats.memUsed,
      memLimit: stats.memLimit,
      sampledAt: new Date(),
    });
  });
}

/** Latest points for the chart (old → new). */
export async function loadHistory(connectionId: string, containerId: string): Promise<StatPoint[]> {
  const rows = await db
    .select()
    .from(containerStat)
    .where(
      and(eq(containerStat.connectionId, connectionId), eq(containerStat.containerId, containerId)),
    )
    .orderBy(desc(containerStat.sampledAt))
    .limit(HISTORY_LIMIT);
  return rows.reverse().map((row) => ({
    cpuPercent: row.cpuPercent,
    memPercent: row.memLimit > 0 ? Math.round((row.memUsed / row.memLimit) * 1000) / 10 : 0,
    at: row.sampledAt.getTime(),
  }));
}

/** Background-captures consumption of containers referenced by "Container" widgets. */
export async function runContainerStatsChecks(): Promise<void> {
  const widgets = await ownedContainerWidgets();
  if (widgets.length === 0) return;

  const connectionRows = await db
    .select()
    .from(integrationConnection)
    .where(
      or(
        eq(integrationConnection.providerId, "docker"),
        eq(integrationConnection.providerId, AGENT_PROVIDER_ID),
      ),
    );
  const connections = new Map(connectionRows.map((conn) => [conn.id, conn]));

  for (const row of widgets) {
    const config = safeJson(row.configJson);
    const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";
    const conn = connections.get(connectionId);
    if (!conn || conn.userId !== row.ownerId) continue;

    const items = Array.isArray(config.items) ? config.items : [];
    const ids = items
      .map((it) => (it && typeof it === "object" ? (it as { id?: unknown }).id : undefined))
      .filter((id): id is string => typeof id === "string" && id.length > 0);

    for (const id of ids) {
      try {
        await recordStat(connectionId, id, await containerStats(conn, id));
      } catch {
        // container is stopped or unavailable — skip
      }
    }
  }
}
