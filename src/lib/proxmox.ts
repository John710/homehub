/**
 * HomeHub — pure Proxmox resource shapes (the client lives in lib/proxmox-api.ts).
 *
 * One cluster/resources call carries nodes and guests alike; the answer is normalized
 * here so a foreign shape cannot poison the widget, exactly like the Docker normalizer.
 */

export interface ProxmoxResource {
  /** "node", "vm", "lxc" or "storage". */
  kind: string;
  id: string;
  name: string;
  node: string;
  status: string;
  /** Storage name for kind "storage" (else ""). */
  storage: string;
  /** Storage content types ("images,iso,backup") for kind "storage". */
  content: string;
  /** CPU load as a fraction (0..1) where reported. */
  cpu: number | null;
  mem: number | null;
  maxmem: number | null;
  disk: number | null;
  maxdisk: number | null;
  uptime: number | null;
}

interface RawResource {
  type?: unknown;
  id?: unknown;
  name?: unknown;
  node?: unknown;
  status?: unknown;
  storage?: unknown;
  content?: unknown;
  cpu?: unknown;
  mem?: unknown;
  maxmem?: unknown;
  disk?: unknown;
  maxdisk?: unknown;
  uptime?: unknown;
}

/**
 * The Authorization value for a stored Proxmox secret, tolerating the common pastes:
 * the full `PVEAPIToken=user@realm!id=secret` (as-is), the same without the prefix
 * (`user@realm!id=secret` — the prefix is added), or a bare secret value combined with
 * the token owner from the connection form's single ID field (`root@pam!homehub`; a bare
 * id without "@" defaults the user to root@pam). A bare secret alone (no owner anywhere)
 * cannot be completed — Proxmox looks the token up by user and id.
 */
export function proxmoxAuthorization(secret: string, tokenOwner?: string): string {
  const value = secret.trim();
  if (value.startsWith("PVEAPIToken=")) return value;
  if (/^[^@\s]+@[^@\s]+![^=\s]+=/.test(value)) return `PVEAPIToken=${value}`;
  const owner = tokenOwner?.trim();
  if (value && owner) {
    return owner.includes("!")
      ? `PVEAPIToken=${owner}=${value}`
      : `PVEAPIToken=root@pam!${owner}=${value}`;
  }
  return value;
}

/**
 * A node name as stored by older widget configs ("node/pve" from the resource id)
 * stripped to the bare hostname ("pve") the API paths expect.
 */
export function normalizeNodeName(node: string): string {
  return node.startsWith("node/") ? node.slice("node/".length) : node;
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Keeps nodes, guests and storages, drops pools and malformed rows. */
export function normalizeProxmoxResources(raw: unknown): ProxmoxResource[] {
  if (!Array.isArray(raw)) return [];
  const out: ProxmoxResource[] = [];
  for (const entry of raw as RawResource[]) {
    if (entry === null || typeof entry !== "object") continue;
    // PVE spells QEMU guests "qemu" in cluster/resources; internally they are "vm".
    const rawKind = str(entry.type);
    const kind = rawKind === "qemu" ? "vm" : rawKind;
    if (kind !== "node" && kind !== "vm" && kind !== "lxc" && kind !== "storage") continue;
    const id = str(entry.id);
    const storageName = str(entry.storage);
    // Node entries carry no `name` — the hostname is in `node` (the id is "node/<name>").
    const name =
      kind === "storage"
        ? storageName || str(entry.name) || id
        : kind === "node"
          ? str(entry.node) || str(entry.name) || id.replace(/^node\//, "")
          : str(entry.name) || id;
    if (!name) continue;
    out.push({
      kind,
      id,
      name,
      node: str(entry.node),
      status: str(entry.status),
      storage: storageName,
      content: str(entry.content),
      cpu: num(entry.cpu),
      mem: num(entry.mem),
      maxmem: num(entry.maxmem),
      disk: num(entry.disk),
      maxdisk: num(entry.maxdisk),
      uptime: num(entry.uptime),
    });
  }
  return out;
}

function recordOf(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** A fraction (0..1) or an already-percent number, as percent. */
function pctOf(value: unknown): number | null {
  const n = num(value);
  if (n === null) return null;
  return n <= 1 ? n * 100 : n;
}

function boolOf(value: unknown): boolean {
  return value === true || value === 1 || value === "1";
}

// ── Node status (/nodes/{node}/status) ────────────────────────────────────────────────────────

export interface ProxmoxNodeStatus {
  cpuPercent: number | null;
  memUsed: number | null;
  memTotal: number | null;
  swapUsed: number | null;
  swapTotal: number | null;
  load1: number | null;
  load5: number | null;
  load15: number | null;
  uptime: number | null;
  rootUsed: number | null;
  rootTotal: number | null;
}

export function normalizeNodeStatus(raw: unknown): ProxmoxNodeStatus {
  const row = recordOf(raw);
  const memory = recordOf(row.memory);
  const swap = recordOf(row.swap);
  const rootfs = recordOf(row.rootfs);
  const load = Array.isArray(row.loadavg) ? row.loadavg : [];
  const loadAt = (i: number): number | null => {
    const v = load[i];
    const n = typeof v === "string" ? Number(v) : num(v);
    return n !== null && Number.isFinite(n) ? n : null;
  };
  return {
    cpuPercent: pctOf(row.cpu),
    memUsed: num(memory.used),
    memTotal: num(memory.total),
    swapUsed: num(swap.used),
    swapTotal: num(swap.total),
    load1: loadAt(0),
    load5: loadAt(1),
    load15: loadAt(2),
    uptime: num(row.uptime),
    rootUsed: num(rootfs.used),
    rootTotal: num(rootfs.total),
  };
}

// ── Guest status + snapshots ──────────────────────────────────────────────────────────────────

export interface ProxmoxGuestStatus {
  /** Guest name ("Immich") from the status/config payload, "" when unknown. */
  name: string;
  status: string;
  cpuPercent: number | null;
  mem: number | null;
  maxmem: number | null;
  disk: number | null;
  maxdisk: number | null;
  uptime: number | null;
}

/** Pure: a guest's display name from a status/config payload (VM `name`, LXC `hostname`). */
export function normalizeGuestName(raw: unknown): string {
  const row = recordOf(raw);
  return str(row.name) || str(row.hostname);
}

export function normalizeGuestStatus(raw: unknown): ProxmoxGuestStatus {
  const row = recordOf(raw);
  return {
    name: normalizeGuestName(raw),
    status: str(row.status),
    cpuPercent: pctOf(row.cpu),
    mem: num(row.mem),
    maxmem: num(row.maxmem),
    disk: num(row.disk),
    maxdisk: num(row.maxdisk),
    uptime: num(row.uptime),
  };
}

export interface ProxmoxSnapshot {
  name: string;
  snaptime: number | null;
  description: string;
}

export function normalizeSnapshots(raw: unknown): ProxmoxSnapshot[] {
  if (!Array.isArray(raw)) return [];
  const out: ProxmoxSnapshot[] = [];
  for (const entry of raw) {
    const row = recordOf(entry);
    const name = str(row.name);
    if (!name || name === "current") continue;
    out.push({ name, snaptime: num(row.snaptime), description: str(row.description) });
  }
  return out;
}

// ── Tasks / backup jobs ───────────────────────────────────────────────────────────────────────

export interface ProxmoxTask {
  upid: string;
  node: string;
  type: string;
  /** Guest id the task acts on (vmid), when it has one. */
  guestId: string;
  user: string;
  starttime: number | null;
  endtime: number | null;
  status: string;
  exitstatus: string;
}

export function normalizeTasks(raw: unknown): ProxmoxTask[] {
  if (!Array.isArray(raw)) return [];
  const out: ProxmoxTask[] = [];
  for (const entry of raw) {
    const row = recordOf(entry);
    const guestRaw = row.id;
    out.push({
      upid: str(row.upid),
      node: str(row.node),
      type: str(row.type),
      guestId: typeof guestRaw === "number" ? String(guestRaw) : str(guestRaw),
      user: str(row.user),
      starttime: num(row.starttime),
      endtime: num(row.endtime),
      status: str(row.status),
      exitstatus: str(row.exitstatus),
    });
  }
  return out;
}

export interface ProxmoxBackupJob {
  id: string;
  storage: string;
  schedule: string;
  mode: string;
  /** Guest selection text as configured ("101,102" or "" for all guests). */
  vmid: string;
  enabled: boolean;
  comment: string;
}

export function normalizeBackupJobs(raw: unknown): ProxmoxBackupJob[] {
  if (!Array.isArray(raw)) return [];
  const out: ProxmoxBackupJob[] = [];
  for (const entry of raw) {
    const row = recordOf(entry);
    const vmidRaw = row.vmid;
    out.push({
      id: str(row.id),
      storage: str(row.storage),
      schedule: str(row.schedule),
      mode: str(row.mode),
      vmid: typeof vmidRaw === "number" ? String(vmidRaw) : str(vmidRaw),
      enabled: boolOf(row.enabled),
      comment: str(row.comment),
    });
  }
  return out;
}

// ── Cluster info (version + status) ───────────────────────────────────────────────────────────

export interface ProxmoxClusterInfo {
  version: string;
  release: string;
  quorumAvailable: boolean;
  votes: number | null;
  expectedVotes: number | null;
  nodesOnline: number;
  nodesTotal: number;
}

export function normalizeClusterInfo(versionRaw: unknown, statusRaw: unknown): ProxmoxClusterInfo {
  const version = recordOf(versionRaw);
  const rows = Array.isArray(statusRaw) ? statusRaw : [];
  let quorumAvailable = false;
  let votes: number | null = null;
  let expectedVotes: number | null = null;
  let nodesOnline = 0;
  let nodesTotal = 0;
  for (const entry of rows) {
    const row = recordOf(entry);
    if (str(row.type) === "cluster") {
      quorumAvailable = boolOf(row.quorum);
      votes = num(row.votes);
      expectedVotes = num(row.expected_votes);
    } else if (str(row.type) === "node") {
      nodesTotal += 1;
      if (boolOf(row.online)) nodesOnline += 1;
    }
  }
  return {
    version: str(version.version),
    release: str(version.release),
    quorumAvailable,
    votes,
    expectedVotes,
    nodesOnline,
    nodesTotal,
  };
}

// ── RRD history ───────────────────────────────────────────────────────────────────────────────

export interface ProxmoxRrdPoint {
  /** Epoch seconds. */
  t: number;
  cpuPercent: number | null;
  memPercent: number | null;
  netTotal: number | null;
  diskTotal: number | null;
}

/** Downsamples an rrddata series to at most `maxPoints`, keeping first and last. */
export function normalizeRrd(raw: unknown, maxPoints = 60): ProxmoxRrdPoint[] {
  if (!Array.isArray(raw)) return [];
  const stride = Math.max(1, Math.ceil(raw.length / maxPoints));
  const out: ProxmoxRrdPoint[] = [];
  for (let i = 0; i < raw.length; i += stride) {
    const row = recordOf(raw[i]);
    // Guests report mem/maxmem; nodes report memused/memtotal (and root used/total).
    const mem = num(row.mem) ?? num(row.memused);
    const memMax = num(row.maxmem) ?? num(row.memtotal);
    const netIn = num(row.netin);
    const netOut = num(row.netout);
    const diskRead = num(row.diskread);
    const diskWrite = num(row.diskwrite);
    const rootUsed = num(row.rootused);
    out.push({
      t: num(row.time) ?? 0,
      cpuPercent: pctOf(row.cpu),
      memPercent:
        mem !== null && memMax !== null && memMax > 0
          ? (mem / memMax) * 100
          : mem !== null && mem <= 1
            ? mem * 100
            : null,
      netTotal: netIn !== null || netOut !== null ? (netIn ?? 0) + (netOut ?? 0) : null,
      diskTotal:
        diskRead !== null || diskWrite !== null ? (diskRead ?? 0) + (diskWrite ?? 0) : rootUsed,
    });
  }
  return out;
}

// ── Replication / HA / network ────────────────────────────────────────────────────────────────

export interface ProxmoxReplicationJob {
  id: string;
  type: string;
  source: string;
  target: string;
  schedule: string;
  enabled: boolean;
  lastSync: number | null;
  lastExitStatus: string;
}

export function normalizeReplicationJobs(raw: unknown): ProxmoxReplicationJob[] {
  if (!Array.isArray(raw)) return [];
  const out: ProxmoxReplicationJob[] = [];
  for (const entry of raw) {
    const row = recordOf(entry);
    out.push({
      id: str(row.id),
      type: str(row.type),
      source: str(row.source),
      target: str(row.target),
      schedule: str(row.schedule),
      enabled: boolOf(row.enabled),
      lastSync: num(row.last_sync),
      lastExitStatus: str(row.last_exit_status),
    });
  }
  return out;
}

export interface ProxmoxHaResource {
  sid: string;
  state: string;
  node: string;
  type: string;
}

export interface ProxmoxHa {
  resources: ProxmoxHaResource[];
  groups: string[];
}

/** HA resources from /cluster/ha/resources (a bare array of {sid, state, node, type}). */
export function normalizeHaResources(raw: unknown): ProxmoxHaResource[] {
  if (!Array.isArray(raw)) return [];
  const out: ProxmoxHaResource[] = [];
  for (const entry of raw) {
    const row = recordOf(entry);
    out.push({
      sid: str(row.sid) || str(row.id),
      state: str(row.state),
      node: str(row.node),
      type: str(row.type),
    });
  }
  return out;
}

/** HA group names from /cluster/ha/groups (objects with a group/name field). */
export function normalizeHaGroups(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const entry of raw) {
    const row = recordOf(entry);
    const name = str(row.group) || str(row.name);
    if (name) out.push(name);
  }
  return out;
}

export function normalizeHa(raw: unknown): ProxmoxHa {
  const root = recordOf(raw);
  const resourcesRaw = Array.isArray(root.resources) ? root.resources : [];
  const groupsRaw = Array.isArray(root.groups) ? root.groups : [];
  const resources: ProxmoxHaResource[] = [];
  for (const entry of resourcesRaw) {
    const row = recordOf(entry);
    resources.push({
      sid: str(row.sid),
      state: str(row.state),
      node: str(row.node),
      type: str(row.type),
    });
  }
  const groups: string[] = [];
  for (const entry of groupsRaw) {
    const row = recordOf(entry);
    const name = str(row.group) || str(row.name);
    if (name) groups.push(name);
  }
  return { resources, groups };
}

export interface ProxmoxInterface {
  iface: string;
  type: string;
  active: boolean;
  address: string;
  gateway: string;
  bridgePorts: string;
}

export function normalizeNetwork(raw: unknown): ProxmoxInterface[] {
  if (!Array.isArray(raw)) return [];
  const out: ProxmoxInterface[] = [];
  for (const entry of raw) {
    const row = recordOf(entry);
    const iface = str(row.iface);
    if (!iface) continue;
    const ports = Array.isArray(row.bridge_ports)
      ? row.bridge_ports.filter((p): p is string => typeof p === "string").join(", ")
      : str(row.bridge_ports);
    out.push({
      iface,
      type: str(row.type),
      active: boolOf(row.active),
      address: str(row.address),
      gateway: str(row.gateway),
      bridgePorts: ports,
    });
  }
  return out;
}
