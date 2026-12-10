"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Tooltip } from "@/components/tooltip";
import { SYSTEM_METRICS, type SystemMetric } from "@/lib/widgets";
import { Sparkline } from "@/widgets/sparkline";

interface DiskUsage {
  device: string;
  mount: string;
  used: number;
  total: number;
  percent: number;
}

interface DiskPoint {
  device: string;
  mount: string;
  percent: number;
}

interface SystemStats {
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
}

interface SystemPoint {
  cpuPercent: number;
  memPercent: number;
  disks: DiskPoint[];
  at: number;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}д ${hours}ч`;
  if (hours > 0) return `${hours}ч ${minutes}м`;
  return `${minutes}м`;
}

/** A number card with a usage bar: CPU, memory, one disk. */
function Stat({
  label,
  value,
  sub,
  ratio,
}: {
  label: string;
  value: string;
  sub?: string;
  ratio: number;
}) {
  return (
    <div className="flex min-w-0 flex-col rounded-box border border-base-300 bg-base-200/50 px-2 py-1.5">
      <span className="truncate text-base-content/60 text-[10px] uppercase tracking-wide">
        {label}
      </span>
      <span className="truncate font-medium text-sm tabular-nums">{value}</span>
      {sub && <span className="truncate text-base-content/50 text-[10px]">{sub}</span>}
      <span className="mt-1 h-1 w-full overflow-hidden rounded-full bg-base-300">
        <span
          className={`block h-full ${ratio >= 90 ? "bg-error" : ratio >= 70 ? "bg-warning" : "bg-success"}`}
          style={{ width: `${Math.min(100, ratio)}%` }}
        />
      </span>
    </div>
  );
}

/** The "System" widget: the host metrics the owner chose (CPU, memory, disks, load, uptime). */
export function SystemWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const resources = config.resources === "charts" ? "charts" : "numbers";
  const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [history, setHistory] = useState<SystemPoint[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Older widgets have no metrics field: they show everything.
  const chosen = new Set<SystemMetric>(
    (Array.isArray(config.metrics) ? config.metrics : SYSTEM_METRICS).filter(
      (metric): metric is SystemMetric =>
        (SYSTEM_METRICS as readonly string[]).includes(String(metric)),
    ),
  );
  const show = (metric: SystemMetric) => chosen.has(metric);

  const load = useCallback(async () => {
    try {
      const query = connectionId ? `?connectionId=${encodeURIComponent(connectionId)}` : "";
      const res = await fetch(`/api/system${query}`);
      const data = (await res.json()) as SystemStats & { history?: SystemPoint[]; error?: string };
      if (!res.ok) {
        setError(data.error ?? "error");
        return;
      }
      setStats(data);
      setHistory(Array.isArray(data.history) ? data.history : []);
      setError(null);
    } catch {
      setError("error");
    }
  }, [connectionId]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 3000);
    return () => window.clearInterval(id);
  }, [load]);

  if (error) {
    return (
      <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
        {t("system.unreachable")}
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
        {t("system.loading")}
      </div>
    );
  }

  const disks = Array.isArray(stats.disks) ? stats.disks : [];
  const diskSeries = (mount: string) =>
    history.map((point) => point.disks.find((disk) => disk.mount === mount)?.percent ?? 0);

  const numbers: ReactNode[] = [];
  if (show("cpu")) {
    numbers.push(
      <Stat
        key="cpu"
        label={t("system.cpu")}
        value={`${stats.cpuPercent.toFixed(1)}%`}
        sub={`${stats.cpus} ${t("system.cores")}`}
        ratio={stats.cpuPercent}
      />,
    );
  }
  if (show("memory")) {
    numbers.push(
      <Stat
        key="memory"
        label={t("system.memory")}
        value={formatBytes(stats.memUsed)}
        sub={`/ ${formatBytes(stats.memTotal)}`}
        ratio={stats.memPercent}
      />,
    );
  }
  if (show("disk")) {
    for (const disk of disks) {
      numbers.push(
        <Stat
          key={`disk:${disk.mount}`}
          label={disk.mount}
          value={formatBytes(disk.used)}
          sub={`/ ${formatBytes(disk.total)}`}
          ratio={disk.percent}
        />,
      );
    }
  }

  const charts: ReactNode[] = [];
  if (show("cpu")) {
    charts.push(
      <Sparkline
        key="cpu"
        points={history.map((point) => point.cpuPercent)}
        label={t("system.cpu")}
        value={`${stats.cpuPercent.toFixed(1)}%`}
        sub={`${stats.cpus} ${t("system.cores")}`}
      />,
    );
  }
  if (show("memory")) {
    charts.push(
      <Sparkline
        key="memory"
        points={history.map((point) => point.memPercent)}
        label={t("system.memory")}
        value={formatBytes(stats.memUsed)}
        sub={`/ ${formatBytes(stats.memTotal)}`}
      />,
    );
  }
  if (show("disk")) {
    for (const disk of disks) {
      charts.push(
        <Sparkline
          key={`disk:${disk.mount}`}
          points={diskSeries(disk.mount)}
          label={disk.mount}
          value={formatBytes(disk.used)}
          sub={`/ ${formatBytes(disk.total)}`}
        />,
      );
    }
  }

  const bottom: ReactNode[] = [];
  if (show("load")) {
    bottom.push(
      <Tooltip key="load" label={t("system.loadHint")} className="min-w-0">
        <div className="flex w-full min-w-0 items-center justify-center gap-1.5 rounded-box border border-base-300 bg-base-200/50 px-2 py-1">
          <span className="font-medium text-sm tabular-nums">{stats.load1.toFixed(2)}</span>
          <span className="flex min-w-0 flex-col text-base-content/60 text-[10px] leading-tight tabular-nums">
            <span>{stats.load5.toFixed(2)}</span>
            <span>{stats.load15.toFixed(2)}</span>
          </span>
        </div>
      </Tooltip>,
    );
  }
  if (show("uptime")) {
    bottom.push(
      <Tooltip key="uptime" label={t("system.uptimeHint")} className="min-w-0">
        <div className="flex w-full min-w-0 items-center justify-center rounded-box border border-base-300 bg-base-200/50 px-2 py-1.5">
          <span className="truncate font-medium text-sm tabular-nums">
            {formatUptime(stats.uptime)}
          </span>
        </div>
      </Tooltip>,
    );
  }

  return (
    <div className="flex h-full flex-col gap-2 p-2">
      {resources === "charts" ? (
        <div className="flex flex-col gap-2">{charts}</div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{numbers}</div>
      )}

      {bottom.length > 0 && (
        <div className={`mt-auto grid gap-2 ${bottom.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
          {bottom}
        </div>
      )}
    </div>
  );
}
