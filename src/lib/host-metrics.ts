/**
 * HomeHub — metrics of a remote host, read from a HomeBro agent.
 *
 * HomeBro (server.mjs, image ghcr.io/john710/homebro) answers `/metrics` with the
 * same shape the local reader produces (lib/system-metrics.ts). The answer is coerced here, so a
 * broken or foreign service cannot poison the widget or the history table.
 */

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { connectionJson } from "@/lib/connection-http";
import { AGENT_PROVIDER_ID } from "@/lib/infra";
import { checkAgentHost } from "@/lib/notify-sources";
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
  /** Network throughput when the agent reports it, else null (older agents do not). */
  network: { rxBps: number; txBps: number } | null;
  /** CPU temperature when the agent reports it, else null. */
  tempC: number | null;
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
  if (
    !raw ||
    typeof raw !== "object" ||
    Array.isArray(raw) ||
    !["cpuPercent", "memUsed", "memTotal", "memPercent", "uptime", "cpus"].every(
      (key) => typeof raw[key] === "number" && Number.isFinite(raw[key]) && Number(raw[key]) >= 0,
    ) ||
    Number(raw.memTotal) <= 0 ||
    Number(raw.cpus) < 1 ||
    !Array.isArray(raw.disks)
  ) {
    throw new Error("Invalid agent metrics response");
  }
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
    network:
      raw?.network && typeof raw.network === "object"
        ? {
            rxBps: num((raw.network as Record<string, unknown>).rxBps),
            txBps: num((raw.network as Record<string, unknown>).txBps),
          }
        : null,
    tempC: typeof raw?.tempC === "number" && Number.isFinite(raw.tempC) ? raw.tempC : null,
  };
}

/** Background-captures every agent host's metrics for history. */
export async function sampleHostStats(): Promise<void> {
  const connections = await db
    .select()
    .from(integrationConnection)
    .where(eq(integrationConnection.providerId, AGENT_PROVIDER_ID));

  for (const conn of connections) {
    let metrics: HostMetrics | null = null;
    try {
      metrics = await fetchHostMetrics(conn);
      await recordSystemStat(conn.id, {
        cpuPercent: metrics.cpuPercent,
        memPercent: metrics.memPercent,
        disks: metrics.disks,
      });
    } catch {
      // The host is unavailable right now; the next tick will retry.
      metrics = null;
    }
    // The watcher counts consecutive failures (a host rings only once truly gone)
    // and latches full disks; it never throws into the sampler.
    await checkAgentHost(conn, metrics).catch(() => {});
  }
}
