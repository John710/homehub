/**
 * HomeHub — server-side Proxmox requests through a connection (the widget's data source).
 */

import type { integrationConnection } from "@/db/schema";
import { connectionJson } from "@/lib/connection-http";
import { normalizeProxmoxResources, type ProxmoxResource } from "@/lib/proxmox";

type ConnectionRow = typeof integrationConnection.$inferSelect;

/** Node and guest list of the cluster behind a Proxmox connection. */
export async function fetchProxmoxResources(conn: ConnectionRow): Promise<ProxmoxResource[]> {
  const answer = await connectionJson<{ data?: unknown }>(
    conn,
    "/api2/json/cluster/resources",
    "GET",
    1024 * 1024,
  );
  return normalizeProxmoxResources(answer?.data);
}
