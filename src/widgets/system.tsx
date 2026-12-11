"use client";

import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import type { ConnectionOption } from "@/components/grid/grid-board";
import { HostIcon } from "@/components/host-icon";
import { Tooltip } from "@/components/tooltip";
import { formatBytes } from "@/lib/format";
import { isHostType } from "@/lib/infra";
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

type Translator = (key: string, values?: Record<string, string | number>) => string;

function formatUptime(seconds: number, t: Translator): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return t("system.uptimeDaysHours", { days, hours });
  if (hours > 0) return t("system.uptimeHours", { hours, minutes });
  return t("system.uptimeMinutes", { minutes });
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
export function SystemWidget({
  config,
  connections = [],
}: {
  config: Record<string, unknown>;
  connections?: ConnectionOption[];
}) {
  const t = useTranslations();
  const locale = useLocale();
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

  // The host this widget shows: the local one, or an agent connection with its own icon and name.
  const host = connectionId ? connections.find((item) => item.id === connectionId) : undefined;
  const hostName = connectionId
    ? host?.name || host?.baseUrl || connectionId
    : t("system.hostLocal");
  const hostType = isHostType(host?.hostType) ? host.hostType : "server";

  const header = (
    <div className="flex min-w-0 items-center gap-1.5 px-1 text-base-content/60 text-xs">
      {host?.icon ? (
        // biome-ignore lint/performance/noImgElement: the owner-uploaded icon is served by our route
        <img src={host.icon} alt="" className="size-4 shrink-0 rounded object-contain" />
      ) : (
        <HostIcon type={hostType} className="size-4 shrink-0" />
      )}
      <span className="truncate">{hostName}</span>
    </div>
  );

  if (error) {
    return (
      <div className="flex h-full flex-col gap-1 p-2">
        {header}
        <div className="flex flex-1 items-center justify-center text-center text-base-content/60 text-sm">
          {t("system.unreachable")}
        </div>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="flex h-full flex-col gap-1 p-2">
        {header}
        <div className="flex flex-1 items-center justify-center text-center text-base-content/60 text-sm">
          {t("system.loading")}
        </div>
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
        value={formatBytes(stats.memUsed, locale)}
        sub={`/ ${formatBytes(stats.memTotal, locale)}`}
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
          value={formatBytes(disk.used, locale)}
          sub={`/ ${formatBytes(disk.total, locale)}`}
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
        value={formatBytes(stats.memUsed, locale)}
        sub={`/ ${formatBytes(stats.memTotal, locale)}`}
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
          value={formatBytes(disk.used, locale)}
          sub={`/ ${formatBytes(disk.total, locale)}`}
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
            {formatUptime(stats.uptime, t)}
          </span>
        </div>
      </Tooltip>,
    );
  }

  return (
    <div className="flex h-full flex-col gap-2 p-2">
      {header}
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
