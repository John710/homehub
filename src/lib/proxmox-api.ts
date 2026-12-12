/**
 * HomeHub — server-side Proxmox requests through a connection (the widgets' data source).
 *
 * One authenticated GET helper serves every read (resources, node status, tasks, backups,
 * cluster info, RRD, replication, HA, network, guest status/snapshots); guest power actions
 * POST through the matching helper. The token secret is assembled by proxmoxAuthorization.
 */

import type { integrationConnection } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { HttpError, httpRequest } from "@/lib/http";
import {
  normalizeBackupJobs,
  normalizeClusterInfo,
  normalizeGuestName,
  normalizeGuestStatus,
  normalizeHaGroups,
  normalizeHaResources,
  normalizeNetwork,
  normalizeNodeName,
  normalizeNodeStatus,
  normalizeProxmoxResources,
  normalizeReplicationJobs,
  normalizeRrd,
  normalizeSnapshots,
  normalizeTasks,
  type ProxmoxBackupJob,
  type ProxmoxClusterInfo,
  type ProxmoxGuestStatus,
  type ProxmoxHa,
  type ProxmoxInterface,
  type ProxmoxNodeStatus,
  type ProxmoxReplicationJob,
  type ProxmoxResource,
  type ProxmoxRrdPoint,
  type ProxmoxSnapshot,
  type ProxmoxTask,
  proxmoxAuthorization,
} from "@/lib/proxmox";
import { safeJson } from "@/lib/tenant";

type ConnectionRow = typeof integrationConnection.$inferSelect;

function authOf(conn: ConnectionRow): {
  headers: Record<string, string>;
  insecureTls: boolean;
} {
  const extra = safeJson(conn.extraJson);
  const headerName =
    typeof extra.headerName === "string" && extra.headerName ? extra.headerName : "Authorization";
  const secret = conn.secretBlob ? decryptSecret(conn.secretBlob) : "";
  const tokenId = typeof extra.tokenId === "string" ? extra.tokenId.trim() : "";
  const legacyUser = typeof extra.tokenUser === "string" ? extra.tokenUser.trim() : "";
  const tokenOwner = tokenId.includes("!")
    ? tokenId
    : legacyUser && tokenId
      ? `${legacyUser}!${tokenId}`
      : tokenId;
  return {
    headers: { [headerName]: proxmoxAuthorization(secret, tokenOwner || undefined) },
    insecureTls: extra.allowInsecureTls === true,
  };
}

async function proxmoxRequest(
  conn: ConnectionRow,
  path: string,
  method: "GET" | "POST" = "GET",
): Promise<unknown> {
  const { headers, insecureTls } = authOf(conn);
  const apiPath = path.startsWith("/api2/") ? path : `/api2/json${path}`;
  const target = new URL(apiPath, conn.baseUrl).toString();
  const res = await httpRequest(target, {
    method,
    headers,
    timeoutMs: 12_000,
    maxBytes: 4 * 1024 * 1024,
    insecureTls,
  });
  if (res.status >= 400) {
    throw new HttpError(res.status === 404 ? 404 : 502, `Proxmox HTTP ${res.status} ${path}`);
  }
  if (!res.text) return null;
  const parsed = JSON.parse(res.text) as { data?: unknown };
  return parsed.data ?? parsed;
}

const enc = encodeURIComponent;
/** A node path segment: older widget configs store "node/pve" — the API wants "pve". */
const nodeSeg = (node: string): string => enc(normalizeNodeName(node));

/** Node and guest list of the cluster behind a Proxmox connection. */
export async function fetchProxmoxResources(conn: ConnectionRow): Promise<ProxmoxResource[]> {
  const data = await proxmoxRequest(conn, "/api2/json/cluster/resources");
  return normalizeProxmoxResources(data);
}

/** One node's status line (cpu/mem/swap/load/uptime/root disk). */
export async function fetchNodeStatus(
  conn: ConnectionRow,
  node: string,
): Promise<ProxmoxNodeStatus> {
  const data = await proxmoxRequest(conn, `/nodes/${nodeSeg(node)}/status`);
  return normalizeNodeStatus(data);
}

/**
 * Recent cluster tasks. The endpoint accepts no limit/type filters (PVE answers 400
 * "property is not defined in schema"), so it is fetched whole and sliced/filtered here.
 */
export async function fetchTasks(conn: ConnectionRow, limit = 25): Promise<ProxmoxTask[]> {
  const data = await proxmoxRequest(conn, "/cluster/tasks");
  return normalizeTasks(data).slice(0, limit);
}

/** Backup jobs plus the recent vzdump runs under them. */
export async function fetchBackups(
  conn: ConnectionRow,
): Promise<{ jobs: ProxmoxBackupJob[]; runs: ProxmoxTask[] }> {
  const [jobsRaw, tasksRaw] = await Promise.all([
    proxmoxRequest(conn, "/cluster/backup"),
    proxmoxRequest(conn, "/cluster/tasks"),
  ]);
  return {
    jobs: normalizeBackupJobs(jobsRaw),
    runs: normalizeTasks(tasksRaw)
      .filter((task) => task.type === "vzdump")
      .slice(0, 25),
  };
}

/** Version + quorum + node online counts. */
export async function fetchClusterInfo(conn: ConnectionRow): Promise<ProxmoxClusterInfo> {
  const [versionRaw, statusRaw] = await Promise.all([
    proxmoxRequest(conn, "/version"),
    proxmoxRequest(conn, "/cluster/status"),
  ]);
  return normalizeClusterInfo(versionRaw, statusRaw);
}

/** RRD history for a node or a guest over a timeframe (day/week/month). */
export async function fetchRrd(
  conn: ConnectionRow,
  target: { kind: "node" | "vm" | "lxc"; node: string; vmid?: string; timeframe?: string },
): Promise<ProxmoxRrdPoint[]> {
  const timeframe = target.timeframe ?? "day";
  const path =
    target.kind === "node"
      ? `/nodes/${nodeSeg(target.node)}/rrddata?timeframe=${enc(timeframe)}&cf=AVERAGE`
      : `/nodes/${nodeSeg(target.node)}/${target.kind === "vm" ? "qemu" : "lxc"}/${enc(target.vmid ?? "")}/rrddata?timeframe=${enc(timeframe)}&cf=AVERAGE`;
  const data = await proxmoxRequest(conn, path);
  return normalizeRrd(data);
}

/** Replication jobs with their last-sync state. */
export async function fetchReplication(conn: ConnectionRow): Promise<ProxmoxReplicationJob[]> {
  const data = await proxmoxRequest(conn, "/cluster/replication");
  return normalizeReplicationJobs(data);
}

/** HA resources and groups (the groups endpoint 500s when HA has no groups — tolerated). */
export async function fetchHa(conn: ConnectionRow): Promise<ProxmoxHa> {
  const [resourcesRaw, groupsRaw] = await Promise.all([
    proxmoxRequest(conn, "/cluster/ha/resources"),
    proxmoxRequest(conn, "/cluster/ha/groups").catch(() => []),
  ]);
  return {
    resources: normalizeHaResources(resourcesRaw),
    groups: normalizeHaGroups(groupsRaw),
  };
}

/** One node's network interfaces. */
export async function fetchNodeNetwork(
  conn: ConnectionRow,
  node: string,
): Promise<ProxmoxInterface[]> {
  const data = await proxmoxRequest(conn, `/nodes/${nodeSeg(node)}/network`);
  return normalizeNetwork(data);
}

export type GuestKind = "vm" | "lxc";
const GUEST_PATH_SEGMENT: Record<GuestKind, string> = { vm: "qemu", lxc: "lxc" };

/** One guest's current status line. */
export async function fetchGuestStatus(
  conn: ConnectionRow,
  kind: GuestKind,
  node: string,
  vmid: string,
): Promise<ProxmoxGuestStatus> {
  const data = await proxmoxRequest(
    conn,
    `/nodes/${nodeSeg(node)}/${GUEST_PATH_SEGMENT[kind]}/${enc(vmid)}/status/current`,
  );
  const status = normalizeGuestStatus(data);
  if (!status.name) {
    // Older/other endpoints omit the name — the guest config always carries it.
    try {
      const config = await proxmoxRequest(
        conn,
        `/nodes/${nodeSeg(node)}/${GUEST_PATH_SEGMENT[kind]}/${enc(vmid)}/config`,
      );
      status.name = normalizeGuestName(config);
    } catch {
      // The name is decoration; the status line stands without it.
    }
  }
  return status;
}

/** One guest's snapshots (the live "current" pseudo-snapshot is filtered out). */
export async function fetchGuestSnapshots(
  conn: ConnectionRow,
  kind: GuestKind,
  node: string,
  vmid: string,
): Promise<ProxmoxSnapshot[]> {
  const data = await proxmoxRequest(
    conn,
    `/nodes/${nodeSeg(node)}/${GUEST_PATH_SEGMENT[kind]}/${enc(vmid)}/snapshot`,
  );
  return normalizeSnapshots(data);
}

export type GuestAction = "start" | "stop" | "shutdown" | "reboot" | "suspend" | "resume";

/** Start/stop/shutdown/reboot/suspend/resume a guest. */
export async function guestAction(
  conn: ConnectionRow,
  kind: GuestKind,
  node: string,
  vmid: string,
  action: GuestAction,
): Promise<void> {
  await proxmoxRequest(
    conn,
    `/nodes/${nodeSeg(node)}/${GUEST_PATH_SEGMENT[kind]}/${enc(vmid)}/status/${action}`,
    "POST",
  );
}
