/** Typed HomeHub adapter over the same Linux reader embedded in HomeBro. */
import { createLinuxMetricsReader } from "./linux-metrics.mjs";

export interface DiskUsage {
  /** The device or dataset (for example /dev/sda1, tank/data). */
  device: string;
  /** The mount point on the host (for example / or /mnt/data). */
  mount: string;
  used: number;
  total: number;
  percent: number;
}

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

const metrics = createLinuxMetricsReader();
export async function readSystemMetrics(): Promise<SystemMetrics> {
  return metrics.readSystemMetrics();
}
