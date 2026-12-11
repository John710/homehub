import fs from "node:fs";
import os from "node:os";

/**
 * HomeHub — host system metrics.
 *
 * CPU and memory are read from /proc (in a container the kernel is shared with the host, so these
 * are host metrics). CPU usage is computed from the difference with the previous read.
 *
 * Disks: a container does not see the host's disks unless the host root is mounted at /host
 * (see docker-compose.yml: `- /:/host:ro`). When it is, the host's own mount table is read
 * (/host/proc/1/mounts) and every real filesystem is reported, so several disks are shown without
 * any configuration. Without that mount only the container's own mounts are visible, which still
 * yields the root disk.
 */

/** Where the host root is mounted read-only, or "" when it is not (see docker-compose.yml). */
const HOST_ROOT = "/host";

/** Filesystem types that are real storage; everything else (proc, tmpfs, overlay, ...) is skipped. */
const REAL_FILESYSTEMS = new Set([
  "ext2",
  "ext3",
  "ext4",
  "xfs",
  "btrfs",
  "zfs",
  "f2fs",
  "vfat",
  "msdos",
  "exfat",
  "ntfs",
  "ntfs3",
  "fuseblk",
  "reiserfs",
  "jfs",
  "udf",
  "iso9660",
  "hfs",
  "hfsplus",
  "nfs",
  "nfs4",
  "cifs",
  "smb3",
]);

/** Mount points that are system noise on a home dashboard. */
const SKIP_MOUNTS = ["/boot", "/sys", "/proc", "/dev", "/run", "/snap"];

let prevCpu: { idle: number; total: number } | null = null;

function readCpu(): { idle: number; total: number } {
  const line = fs.readFileSync("/proc/stat", "utf8").split("\n")[0] ?? "";
  const parts = line.trim().split(/\s+/).slice(1).map(Number);
  const [user = 0, nice = 0, system = 0, idle = 0, iowait = 0, irq = 0, softirq = 0, steal = 0] =
    parts;
  return {
    idle: idle + iowait,
    total: user + nice + system + idle + iowait + irq + softirq + steal,
  };
}

function readMem(): { total: number; used: number } {
  const text = fs.readFileSync("/proc/meminfo", "utf8");
  const kb = (key: string) => {
    const match = text.match(new RegExp(`^${key}:\\s+(\\d+) kB`, "m"));
    return match ? Number(match[1]) * 1024 : 0;
  };
  const total = kb("MemTotal");
  const available = kb("MemAvailable");
  return { total, used: Math.max(0, total - available) };
}

function percent(used: number, total: number): number {
  return total > 0 ? Math.round((used / total) * 1000) / 10 : 0;
}

/** One real filesystem of the host. */
export interface DiskUsage {
  /** The device or dataset (for example /dev/sda1, tank/data). */
  device: string;
  /** The mount point on the host (for example / or /mnt/data). */
  mount: string;
  used: number;
  total: number;
  percent: number;
}

/** The mount table to read and the prefix the statfs paths need. */
function hostMounts(): { path: string; prefix: string } {
  const host = `${HOST_ROOT}/proc/1/mounts`;
  try {
    fs.accessSync(host, fs.constants.R_OK);
    return { path: host, prefix: HOST_ROOT };
  } catch {
    return { path: "/proc/mounts", prefix: "" };
  }
}

/** The octal escapes the mount table uses for spaces and other awkward characters. */
function unescapeMount(value: string): string {
  return value.replace(/\\(\d{3})/g, (_match, octal: string) => {
    return String.fromCharCode(Number.parseInt(octal, 8));
  });
}

/** Every real filesystem of the host, the root disk first. */
function readDisks(): DiskUsage[] {
  const { path, prefix } = hostMounts();
  let text: string;
  try {
    text = fs.readFileSync(path, "utf8");
  } catch {
    return [];
  }

  // One device may be mounted (or bind-mounted) several times: keep "/" when it is there, else the
  // shortest mount point, so a work directory never hides a disk.
  const mounts = new Map<string, string>();
  for (const line of text.split("\n")) {
    const parts = line.split(" ");
    if (parts.length < 3) continue;
    const [device, rawMount, type] = parts;
    if (!REAL_FILESYSTEMS.has(type)) continue;

    const mount = unescapeMount(rawMount);
    if (SKIP_MOUNTS.some((skip) => mount === skip || mount.startsWith(`${skip}/`))) continue;

    const current = mounts.get(device);
    if (!current) {
      mounts.set(device, mount);
    } else if (mount === "/" || (current !== "/" && mount.length < current.length)) {
      mounts.set(device, mount);
    }
  }

  const disks: DiskUsage[] = [];
  for (const [device, mount] of mounts) {
    try {
      const stat = fs.statfsSync(`${prefix}${mount}`);
      const total = stat.blocks * stat.bsize;
      const used = (stat.blocks - stat.bfree) * stat.bsize;
      disks.push({ device, mount, used, total, percent: percent(used, total) });
    } catch {
      // A mount that vanished between the read and the statfs is simply not shown.
    }
  }

  return disks.sort((a, b) => {
    if (a.mount === "/") return -1;
    if (b.mount === "/") return 1;
    return a.mount.localeCompare(b.mount);
  });
}

/** Network throughput over all non-loopback interfaces, bits per second. */
export interface NetworkStats {
  rxBps: number;
  txBps: number;
}

export interface SystemMetrics {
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
  /** Throughput since the previous read; null on the first read and where /proc is unavailable. */
  network: NetworkStats | null;
  /** The hottest CPU thermal zone, °C; null where the host exposes none. */
  tempC: number | null;
}

let prevNet: { rx: number; tx: number; at: number } | null = null;

/** Sums the byte counters of /proc/net/dev over every interface but loopback. */
function readNetCounters(): { rx: number; tx: number } | null {
  for (const path of [`${HOST_ROOT}/proc/net/dev`, "/proc/net/dev"]) {
    try {
      const text = fs.readFileSync(path, "utf8");
      let rx = 0;
      let tx = 0;
      for (const line of text.split("\n")) {
        const [namePart, rest] = line.split(":");
        const name = namePart?.trim();
        if (!name || name === "lo" || !rest) continue;
        const fields = rest.trim().split(/\s+/).map(Number);
        rx += fields[0] ?? 0;
        tx += fields[8] ?? 0;
      }
      return { rx, tx };
    } catch {
      // Try the next path (the container's own /proc when /host is not mounted).
    }
  }
  return null;
}

/** The throughput since the previous read, or null when there is nothing to diff against. */
function readNetwork(): NetworkStats | null {
  const counters = readNetCounters();
  if (!counters) return null;
  const now = Date.now();
  const previous = prevNet;
  prevNet = { ...counters, at: now };
  if (!previous || now <= previous.at) return null;
  const seconds = (now - previous.at) / 1000;
  const rxBps = Math.max(0, ((counters.rx - previous.rx) * 8) / seconds);
  const txBps = Math.max(0, ((counters.tx - previous.tx) * 8) / seconds);
  return { rxBps: Math.round(rxBps), txBps: Math.round(txBps) };
}

/** The hottest CPU thermal zone under /sys (millidegrees), or null where there is none. */
function readTemp(): number | null {
  const roots = [`${HOST_ROOT}/sys/class/thermal`, "/sys/class/thermal"];
  for (const root of roots) {
    let zones: string[];
    try {
      zones = fs.readdirSync(root);
    } catch {
      continue;
    }
    let hottest: number | null = null;
    for (const zone of zones) {
      if (!zone.startsWith("thermal_zone")) continue;
      try {
        const milli = Number(fs.readFileSync(`${root}/${zone}/temp`, "utf8").trim());
        if (!Number.isFinite(milli) || milli <= 0) continue;
        // The maximum over zones prefers the hottest sensor (the CPU package, where present).
        const celsius = milli / 1000;
        if (hottest === null || celsius > hottest) hottest = celsius;
      } catch {
        // A zone that vanished mid-read is simply skipped.
      }
    }
    if (hottest !== null) return Math.round(hottest * 10) / 10;
  }
  return null;
}

export function readSystemMetrics(): SystemMetrics {
  let cpuPercent = 0;
  try {
    const now = readCpu();
    if (prevCpu && now.total > prevCpu.total) {
      const dTotal = now.total - prevCpu.total;
      const dIdle = now.idle - prevCpu.idle;
      cpuPercent = Math.max(0, Math.min(100, (1 - dIdle / dTotal) * 100));
    }
    prevCpu = now;
  } catch {
    cpuPercent = 0;
  }

  let mem = { total: 0, used: 0 };
  try {
    mem = readMem();
  } catch {
    mem = { total: 0, used: 0 };
  }

  const load = os.loadavg();
  return {
    cpuPercent: Math.round(cpuPercent * 10) / 10,
    memUsed: mem.used,
    memTotal: mem.total,
    memPercent: percent(mem.used, mem.total),
    disks: readDisks(),
    load1: load[0] ?? 0,
    load5: load[1] ?? 0,
    load15: load[2] ?? 0,
    uptime: os.uptime(),
    cpus: os.cpus().length,
    network: readNetwork(),
    tempC: readTemp(),
  };
}
