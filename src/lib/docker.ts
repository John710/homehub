/**
 * HomeHub — pure helpers for the Docker Engine API.
 *
 * Here there is only response normalization (no network calls), so it can be
 * covered by unit tests. The Docker requests themselves live in the `/api/docker` route.
 */

export interface DockerPort {
  privatePort: number;
  publicPort?: number;
  type: string;
  ip?: string;
}

export interface DockerContainer {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  created: number;
  labels: Record<string, string>;
  ports: DockerPort[];
}

export interface DockerStats {
  cpuPercent: number;
  memUsed: number;
  memLimit: number;
  memPercent: number;
}

interface RawPort {
  PrivatePort?: number;
  PublicPort?: number;
  Type?: string;
  IP?: string;
}

export interface RawContainer {
  Id?: string;
  Names?: string[];
  Image?: string;
  State?: string;
  Status?: string;
  Created?: number;
  Labels?: Record<string, string>;
  Ports?: RawPort[];
}

/** Maps a container from `/containers/json` to our shape. */
export function normalizeContainer(raw: RawContainer): DockerContainer {
  const name = (raw.Names?.[0] ?? "").replace(/^\//, "");
  return {
    id: raw.Id ?? "",
    name,
    image: raw.Image ?? "",
    state: raw.State ?? "unknown",
    status: raw.Status ?? "",
    created: raw.Created ?? 0,
    labels: raw.Labels ?? {},
    ports: (raw.Ports ?? [])
      .filter((p) => typeof p.PrivatePort === "number")
      .map((p) => ({
        privatePort: p.PrivatePort as number,
        publicPort: typeof p.PublicPort === "number" ? p.PublicPort : undefined,
        type: p.Type ?? "tcp",
        ip: p.IP,
      })),
  };
}

interface RawStats {
  cpu_stats?: {
    cpu_usage?: { total_usage?: number; percpu_usage?: number[] };
    system_cpu_usage?: number;
    online_cpus?: number;
  };
  precpu_stats?: {
    cpu_usage?: { total_usage?: number };
    system_cpu_usage?: number;
  };
  memory_stats?: { usage?: number; limit?: number };
}

/**
 * Computes CPU and memory usage from one-shot stats (`/stats?stream=false`).
 * The CPU formula is the same as in `docker stats`.
 */
export function computeStats(raw: RawStats): DockerStats {
  const cpu = raw.cpu_stats ?? {};
  const pre = raw.precpu_stats ?? {};
  const cpuDelta = (cpu.cpu_usage?.total_usage ?? 0) - (pre.cpu_usage?.total_usage ?? 0);
  const sysDelta = (cpu.system_cpu_usage ?? 0) - (pre.system_cpu_usage ?? 0);
  const online = cpu.online_cpus ?? cpu.cpu_usage?.percpu_usage?.length ?? 1;
  const cpuPercent = sysDelta > 0 && cpuDelta > 0 ? (cpuDelta / sysDelta) * online * 100 : 0;

  const mem = raw.memory_stats ?? {};
  const memUsed = mem.usage ?? 0;
  const memLimit = mem.limit ?? 0;
  const memPercent = memLimit > 0 ? (memUsed / memLimit) * 100 : 0;

  return {
    cpuPercent: Math.round(cpuPercent * 10) / 10,
    memUsed,
    memLimit,
    memPercent: Math.round(memPercent * 10) / 10,
  };
}
