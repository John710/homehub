/** Host metrics algorithm copied inline into the standalone agent; imports are Node builtins. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createCpuSampler } from "./cpu-sampler.mjs";

/** Shared Linux metrics reader; embedded unchanged into HomeBro's single runtime file. */
export function createLinuxMetricsReader({
  hostRoot = "/host",
  io = fs,
  system = os,
  clock = Date.now,
  sleep,
} = {}) {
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

  /** Reads a host /proc file: the mounted host root first, the container's own /proc as fallback. */
  function readProcFile(name) {
    try {
      return io.readFileSync(path.join(hostRoot, "proc", name), "utf8");
    } catch {
      // Missing or unreadable host proc: use the container's proc for this read.
    }
    return io.readFileSync(path.join("/proc", name), "utf8");
  }

  function readCpu() {
    const line = readProcFile("stat").split("\n")[0] ?? "";
    const parts = line.trim().split(/\s+/).slice(1).map(Number);
    const [user = 0, nice = 0, system = 0, idle = 0, iowait = 0, irq = 0, softirq = 0, steal = 0] =
      parts;
    return {
      idle: idle + iowait,
      total: user + nice + system + idle + iowait + irq + softirq + steal,
    };
  }

  function readMem() {
    const text = readProcFile("meminfo");
    const kb = (key) => {
      const match = text.match(new RegExp(`^${key}:\\s+(\\d+) kB`, "m"));
      return match ? Number(match[1]) * 1024 : 0;
    };
    const total = kb("MemTotal");
    const available = kb("MemAvailable");
    if (!Number.isFinite(total) || !Number.isFinite(available)) return { total: 0, used: 0 };
    return { total, used: Math.max(0, Math.min(total, total - available)) };
  }

  function percent(used, total) {
    return total > 0 ? round1((used / total) * 100) : 0;
  }

  function round1(value) {
    return Math.round(value * 10) / 10;
  }

  const readCpuPercent = createCpuSampler(readCpu, { clock, sleep });

  /** The mount table to read and the prefix the statfs paths need. */
  function hostMounts() {
    const hostFile = path.join(hostRoot, "proc/1/mounts");
    try {
      io.accessSync(hostFile, io.constants.R_OK);
      return { file: hostFile, prefix: hostRoot };
    } catch {
      return { file: "/proc/mounts", prefix: "" };
    }
  }

  /** The host's own name from the mounted root, or the container hostname when it is unavailable. */
  function hostName() {
    try {
      const name = io.readFileSync(path.join(hostRoot, "etc/hostname"), "utf8").trim();
      if (name) return name;
    } catch {
      // The host root is not mounted (or not readable): fall back to the container's hostname.
    }
    return system.hostname();
  }

  /** The octal escapes the mount table uses for spaces and other awkward characters. */
  function unescapeMount(value) {
    return value.replace(/\\([0-7]{3})/g, (_match, octal) => {
      return String.fromCharCode(Number.parseInt(octal, 8));
    });
  }

  /** Disks are re-read at most this often, so a dead network mount cannot stall every request. */
  const DISKS_TTL_MS = 15_000;
  /** The last disk list and when it was read; `statfs` on a hung NFS share blocks the whole loop. */
  let disksCache = { at: null, disks: [] };

  /** Every real filesystem of the host, the root disk first. */
  function readDisks() {
    const now = clock();
    const age = disksCache.at === null ? Number.POSITIVE_INFINITY : now - disksCache.at;
    if (age >= 0 && age < DISKS_TTL_MS) return disksCache.disks;

    const disks = [];
    const { file, prefix } = hostMounts();
    let text = "";
    try {
      text = io.readFileSync(file, "utf8");
    } catch {
      // The mount table is unreadable (the host root is gone): no disks until the next try.
    }

    // One device may be mounted (or bind-mounted) several times: keep "/" when it is there, else the
    // shortest mount point, so a work directory never hides a disk.
    const mounts = new Map();
    for (const line of text.split("\n")) {
      const parts = line.split(" ");
      if (parts.length < 3) continue;
      const [device, rawMount, type] = parts;
      if (!REAL_FILESYSTEMS.has(type)) continue;

      const mount = unescapeMount(rawMount);
      if (!mount.startsWith("/") || mount.split("/").includes("..")) continue;
      if (SKIP_MOUNTS.some((skip) => mount === skip || mount.startsWith(`${skip}/`))) continue;

      const current = mounts.get(device);
      if (!current) {
        mounts.set(device, mount);
      } else if (mount === "/" || (current !== "/" && mount.length < current.length)) {
        mounts.set(device, mount);
      }
    }

    for (const [device, mount] of mounts) {
      try {
        const stat = io.statfsSync(path.join(prefix, mount));
        const total = stat.blocks * stat.bsize;
        const used = (stat.blocks - stat.bfree) * stat.bsize;
        disks.push({ device, mount, used, total, percent: percent(used, total) });
      } catch {
        // A mount that vanished between the read and the statfs is simply not shown.
      }
    }

    disks.sort((a, b) => {
      if (a.mount === "/") return -1;
      if (b.mount === "/") return 1;
      return a.mount.localeCompare(b.mount);
    });
    disksCache = { at: now, disks };
    return disks;
  }

  /** The previous network counters with the time they were taken, like the CPU sample. */
  let prevNet = null;

  /** Sums the byte counters of /proc/net/dev over every interface but loopback. */
  function readNetCounters() {
    for (const file of [path.join(hostRoot, "proc/net/dev"), "/proc/net/dev"]) {
      try {
        const text = io.readFileSync(file, "utf8");
        let rx = 0;
        let tx = 0;
        for (const line of text.split("\n")) {
          const [namePart, rest] = line.split(":");
          const name = namePart?.trim();
          if (!name || name === "lo" || !rest) continue;
          const fields = rest.trim().split(/\s+/).map(Number);
          const received = fields[0];
          const sent = fields[8];
          if (
            !Number.isSafeInteger(received) ||
            !Number.isSafeInteger(sent) ||
            received < 0 ||
            sent < 0
          )
            continue;
          rx += received;
          tx += sent;
        }
        return { rx, tx };
      } catch {
        // Try the next path (the container's own /proc when the host root is not mounted).
      }
    }
    return null;
  }

  /** Throughput over every non-loopback interface since the previous read, in bits per second. */
  function readNetwork() {
    const counters = readNetCounters();
    if (!counters) {
      prevNet = null;
      return null;
    }
    const now = clock();
    const previous = prevNet;
    prevNet = { ...counters, at: now };
    if (!previous || now <= previous.at || counters.rx < previous.rx || counters.tx < previous.tx)
      return null;
    const seconds = (now - previous.at) / 1000;
    return {
      rxBps: Math.round(Math.max(0, ((counters.rx - previous.rx) * 8) / seconds)),
      txBps: Math.round(Math.max(0, ((counters.tx - previous.tx) * 8) / seconds)),
    };
  }

  /** The hottest CPU thermal zone under /sys (millidegrees), or null where there is none. */
  function readTemp() {
    for (const root of [path.join(hostRoot, "sys/class/thermal"), "/sys/class/thermal"]) {
      let zones;
      try {
        zones = io.readdirSync(root);
      } catch {
        continue;
      }
      let hottest = null;
      for (const zone of zones) {
        if (!zone.startsWith("thermal_zone")) continue;
        try {
          const milli = Number(io.readFileSync(path.join(root, zone, "temp"), "utf8").trim());
          if (!Number.isFinite(milli) || milli <= 0) continue;
          // The maximum over zones prefers the hottest sensor (the CPU package, where present).
          const celsius = milli / 1000;
          if (hottest === null || celsius > hottest) hottest = celsius;
        } catch {
          // A zone that vanished mid-read is simply skipped.
        }
      }
      if (hottest !== null) return round1(hottest);
    }
    return null;
  }

  async function readSystemMetrics() {
    let cpuPercent = 0;
    try {
      cpuPercent = await readCpuPercent();
    } catch {
      cpuPercent = 0;
    }

    let mem = { total: 0, used: 0 };
    try {
      mem = readMem();
    } catch {
      mem = { total: 0, used: 0 };
    }

    const load = system.loadavg();
    return {
      cpuPercent: round1(cpuPercent),
      memUsed: mem.used,
      memTotal: mem.total,
      memPercent: percent(mem.used, mem.total),
      disks: readDisks(),
      load1: load[0] ?? 0,
      load5: load[1] ?? 0,
      load15: load[2] ?? 0,
      uptime: system.uptime(),
      cpus: system.cpus().length,
      network: readNetwork(),
      tempC: readTemp(),
    };
  }

  return { readSystemMetrics, readHostName: hostName };
}
// suite:linux-metrics:end
