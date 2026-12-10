import fs from "node:fs";
import os from "node:os";

/**
 * HomeHub — host system metrics.
 *
 * CPU and memory are read from /proc (in a container the kernel is shared with the host, so these are
 * host metrics). CPU usage is computed from the difference with the previous read. Disk is the root
 * filesystem (for Docker this is the host disk where the overlay lives).
 */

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

export interface SystemMetrics {
  cpuPercent: number;
  memUsed: number;
  memTotal: number;
  memPercent: number;
  diskUsed: number;
  diskTotal: number;
  diskPercent: number;
  load1: number;
  load5: number;
  load15: number;
  uptime: number;
  cpus: number;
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

  let disk = { total: 0, used: 0 };
  try {
    const stat = fs.statfsSync("/");
    disk = { total: stat.blocks * stat.bsize, used: (stat.blocks - stat.bfree) * stat.bsize };
  } catch {
    disk = { total: 0, used: 0 };
  }

  const load = os.loadavg();
  return {
    cpuPercent: Math.round(cpuPercent * 10) / 10,
    memUsed: mem.used,
    memTotal: mem.total,
    memPercent: percent(mem.used, mem.total),
    diskUsed: disk.used,
    diskTotal: disk.total,
    diskPercent: percent(disk.used, disk.total),
    load1: load[0] ?? 0,
    load5: load[1] ?? 0,
    load15: load[2] ?? 0,
    uptime: os.uptime(),
    cpus: os.cpus().length,
  };
}
