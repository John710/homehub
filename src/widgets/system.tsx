"use client";

/**
 * HomeHub — the "System" widget: the host metrics the owner chose (CPU, memory, disks, load,
 * uptime, and network/temperature where the host reports them), for the local host, an agent
 * host, or several hosts stacked in one card.
 */

import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import type { ConnectionOption } from "@/components/grid/grid-board";
import { HostIcon } from "@/components/host-icon";
import { Tooltip } from "@/components/tooltip";
import { formatBytes } from "@/lib/format";
import { isHostType } from "@/lib/infra";
import { SYSTEM_METRICS, type SystemMetric } from "@/lib/widgets";
import { Sparkline } from "@/widgets/sparkline";
import { WidgetCaption } from "@/widgets/widget-caption";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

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

interface NetworkStats {
  rxBps: number;
  txBps: number;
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
  network: NetworkStats | null;
  tempC: number | null;
}

interface SystemPoint {
  cpuPercent: number;
  memPercent: number;
  disks: DiskPoint[];
  at: number;
}

interface HostData {
  stats: SystemStats | null;
  history: SystemPoint[];
  error: string | null;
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

/** A throughput in the locale's bytes, per second ("12 MB/s"). */
function formatRate(bytesPerSecond: number, locale: string): string {
  return `${formatBytes(bytesPerSecond, locale)}/s`;
}

/** A number card with a usage bar: CPU, memory, one disk, the network, the temperature. */
function Stat({
  label,
  value,
  sub,
  ratio,
}: {
  label: string;
  value: string;
  sub?: string;
  ratio?: number;
}) {
  return (
    <div className="flex min-w-0 flex-col rounded-box border border-base-300 bg-base-200/50 px-2 py-1.5">
      <span className="truncate text-base-content/60 text-[10px] uppercase tracking-wide">
        {label}
      </span>
      <span className="truncate font-medium text-sm tabular-nums">{value}</span>
      {sub && <span className="truncate text-base-content/50 text-[10px]">{sub}</span>}
      {ratio !== undefined && (
        <span className="mt-1 h-1 w-full overflow-hidden rounded-full bg-base-300">
          <span
            className={`block h-full ${ratio >= 90 ? "bg-error" : ratio >= 70 ? "bg-warning" : "bg-success"}`}
            style={{ width: `${Math.min(100, ratio)}%` }}
          />
        </span>
      )}
    </div>
  );
}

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
  const title = typeof config.title === "string" ? config.title : "";
  const showTitle = config.showTitle !== false;

  // The hosts to show: the multi-host list when set, else the legacy single connection (or local).
  const hosts = useMemo(() => {
    const list = Array.isArray(config.connectionIds)
      ? config.connectionIds.filter((id): id is string => typeof id === "string")
      : [];
    if (list.length > 0) return list;
    return [typeof config.connectionId === "string" ? config.connectionId : ""];
  }, [config.connectionIds, config.connectionId]);
  const hostsKey = hosts.join(",");

  // Older widgets have no metrics field: they show everything.
  const chosen = new Set<SystemMetric>(
    (Array.isArray(config.metrics) ? config.metrics : SYSTEM_METRICS).filter(
      (metric): metric is SystemMetric =>
        (SYSTEM_METRICS as readonly string[]).includes(String(metric)),
    ),
  );
  const show = (metric: SystemMetric) => chosen.has(metric);

  const [byHost, setByHost] = useState<Record<string, HostData>>({});

  const load = useCallback(async () => {
    const ids = hostsKey === "" ? [""] : hostsKey.split(",");
    const entries = await Promise.all(
      ids.map(async (connectionId): Promise<[string, HostData]> => {
        try {
          const query = connectionId ? `?connectionId=${encodeURIComponent(connectionId)}` : "";
          const res = await fetch(`/api/system${query}`);
          const data = (await res.json()) as SystemStats & {
            history?: SystemPoint[];
            error?: string;
          };
          if (!res.ok)
            return [connectionId, { stats: null, history: [], error: data.error ?? "error" }];
          const { history, ...stats } = data;
          return [
            connectionId,
            { stats, history: Array.isArray(history) ? history : [], error: null },
          ];
        } catch {
          return [connectionId, { stats: null, history: [], error: "error" }];
        }
      }),
    );
    setByHost((prev) => {
      const next = { ...prev };
      for (const [id, entry] of entries) next[id] = entry;
      return next;
    });
  }, [hostsKey]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 3000);
    return () => window.clearInterval(id);
  }, [load]);

  const hostOption = (connectionId: string) =>
    connectionId ? connections.find((item) => item.id === connectionId) : undefined;
  const hostName = (connectionId: string) =>
    connectionId
      ? hostOption(connectionId)?.name || hostOption(connectionId)?.baseUrl || connectionId
      : t("system.hostLocal");
  const hostIcon = (connectionId: string): ReactNode => {
    const host = hostOption(connectionId);
    if (host?.icon) {
      return (
        // biome-ignore lint/performance/noImgElement: the owner-uploaded icon is served by our route
        <img src={host.icon} alt="" className="size-4 shrink-0 rounded object-contain" />
      );
    }
    return (
      <HostIcon
        type={isHostType(host?.hostType) ? host.hostType : "server"}
        className="size-4 shrink-0"
      />
    );
  };

  const renderHost = (connectionId: string): ReactNode => {
    const data = byHost[connectionId];
    if (!data?.stats) {
      if (data?.error) {
        return (
          <div className="flex flex-1 items-center justify-center p-2 text-center text-base-content/60 text-sm">
            {t("system.unreachable")}
          </div>
        );
      }
      return <WidgetSkeleton rows={2} />;
    }

    const stats = data.stats;
    const history = data.history;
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
    if (show("network") && stats.network) {
      numbers.push(
        <Stat
          key="network"
          label={t("system.network")}
          value={formatRate(stats.network.rxBps / 8, locale)}
          sub={`↑ ${formatRate(stats.network.txBps / 8, locale)}`}
        />,
      );
    }
    if (show("temp") && stats.tempC !== null && stats.tempC !== undefined) {
      numbers.push(
        <Stat
          key="temp"
          label={t("system.temp")}
          value={`${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(stats.tempC)}°`}
          ratio={stats.tempC}
        />,
      );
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
          svgClassName="block h-3 w-full"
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
          svgClassName="block h-3 w-full"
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
            svgClassName="block h-3 w-full"
          />,
        );
      }
    }
    // Network and temperature have no stored history (yet): they stay number cards in both modes.
    if (show("network") && stats.network) {
      charts.push(
        <Stat
          key="network"
          label={t("system.network")}
          value={formatRate(stats.network.rxBps / 8, locale)}
          sub={`↑ ${formatRate(stats.network.txBps / 8, locale)}`}
        />,
      );
    }
    if (show("temp") && stats.tempC !== null && stats.tempC !== undefined) {
      charts.push(
        <Stat
          key="temp"
          label={t("system.temp")}
          value={`${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(stats.tempC)}°`}
          ratio={stats.tempC}
        />,
      );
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
      <>
        {resources === "charts" ? (
          <div className="flex flex-col gap-1">{charts}</div>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{numbers}</div>
        )}
        {bottom.length > 0 && (
          <div
            className={`mt-auto grid gap-2 ${bottom.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}
          >
            {bottom}
          </div>
        )}
      </>
    );
  };

  if (hosts.length === 1) {
    const only = hosts[0];
    return (
      <div className="flex h-full flex-col gap-1.5 overflow-auto p-2">
        <WidgetCaption
          icon={hostIcon(only)}
          title={title || hostName(only)}
          showTitle={showTitle}
          onRefresh={load}
        />
        {renderHost(only)}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-1.5 overflow-auto p-2">
      <WidgetCaption
        icon={hostIcon(hosts[0])}
        title={title || t("widgetType.system")}
        showTitle={showTitle}
        onRefresh={load}
      />
      {hosts.map((connectionId) => (
        <div key={connectionId || "local"} className="flex flex-col gap-1.5">
          <p className="flex items-center gap-1.5 px-1 font-medium text-base-content/60 text-xs">
            {hostIcon(connectionId)}
            <span className="truncate">{hostName(connectionId)}</span>
          </p>
          {renderHost(connectionId)}
        </div>
      ))}
    </div>
  );
}
