/**
 * HomeHub — metrics of a remote host, read from a HomeHub agent.
 *
 * The agent (agent/server.mjs, image ghcr.io/john710/homehub-agent) answers `/metrics` with the
 * same shape the local reader produces (lib/system-metrics.ts). The answer is coerced here, so a
 * broken or foreign service cannot poison the widget or the history table.
 */

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { connectionJson } from "@/lib/connection-http";
import { AGENT_PROVIDER_ID } from "@/lib/infra";
import type { DiskUsage } from "@/lib/system-metrics";
import { recordSystemStat } from "@/lib/system-stats";

type ConnectionRow = typeof integrationConnection.$inferSelect;

export interface HostMetrics {
  cpuPercent: number;
  memUsed: number;
  memTotal: number;
  memPercent: number;
  disks: DiskUsage[];
  load1: number;
  load5: number;
  load15: number;
  uptime: number;
  cpus: number;
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function normalizeDisks(value: unknown): DiskUsage[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => (entry && typeof entry === "object" ? (entry as Record<string, unknown>) : {}))
    .filter((entry) => typeof entry.mount === "string")
    .map((entry) => ({
      device: str(entry.device),
      mount: str(entry.mount),
      used: num(entry.used),
      total: num(entry.total),
      percent: num(entry.percent),
    }));
}

/** Reads one host's metrics from its agent. Throws when the agent is unreachable. */
export async function fetchHostMetrics(conn: ConnectionRow): Promise<HostMetrics> {
  const raw = await connectionJson<Record<string, unknown>>(conn, "/metrics", "GET", 256 * 1024);
  return {
    cpuPercent: num(raw?.cpuPercent),
    memUsed: num(raw?.memUsed),
    memTotal: num(raw?.memTotal),
    memPercent: num(raw?.memPercent),
    disks: normalizeDisks(raw?.disks),
    load1: num(raw?.load1),
    load5: num(raw?.load5),
    load15: num(raw?.load15),
    uptime: num(raw?.uptime),
    cpus: num(raw?.cpus),
  };
}

/** Background-captures every agent host's metrics for history. */
export async function sampleHostStats(): Promise<void> {
  const connections = db
    .select()
    .from(integrationConnection)
    .where(eq(integrationConnection.providerId, AGENT_PROVIDER_ID))
    .all();

  for (const conn of connections) {
    try {
      const metrics = await fetchHostMetrics(conn);
      recordSystemStat(conn.id, {
        cpuPercent: metrics.cpuPercent,
        memPercent: metrics.memPercent,
        disks: metrics.disks,
      });
    } catch {
      // The host is unavailable right now; the next tick will retry.
    }
  }
}
