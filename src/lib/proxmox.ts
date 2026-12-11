/**
 * HomeHub — pure Proxmox resource shapes (the client lives in lib/proxmox-api.ts).
 *
 * One cluster/resources call carries nodes and guests alike; the answer is normalized
 * here so a foreign shape cannot poison the widget, exactly like the Docker normalizer.
 */

export interface ProxmoxResource {
  /** "node", "vm" or "lxc" (storage and friends are dropped). */
  kind: string;
  id: string;
  name: string;
  node: string;
  status: string;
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

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Keeps nodes and guests, drops storage/pools and malformed rows. */
export function normalizeProxmoxResources(raw: unknown): ProxmoxResource[] {
  if (!Array.isArray(raw)) return [];
  const out: ProxmoxResource[] = [];
  for (const entry of raw as RawResource[]) {
    if (entry === null || typeof entry !== "object") continue;
    const kind = str(entry.type);
    if (kind !== "node" && kind !== "vm" && kind !== "lxc") continue;
    const id = str(entry.id);
    const name = str(entry.name) || id;
    if (!name) continue;
    out.push({
      kind,
      id,
      name,
      node: str(entry.node),
      status: str(entry.status),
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
