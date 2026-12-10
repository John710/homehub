"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Tooltip } from "@/components/tooltip";
import { Sparkline } from "@/widgets/sparkline";

interface SystemStats {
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

interface SystemPoint {
  cpuPercent: number;
  memPercent: number;
  diskPercent: number;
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
      <span className="text-base-content/60 text-[10px] uppercase tracking-wide">{label}</span>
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

/** A small one-line card without a bar: load average, uptime. */
function InfoCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex min-w-0 items-baseline gap-1.5 rounded-box border border-base-300 bg-base-200/50 px-2 py-1.5">
      <span className="text-base-content/60 text-[10px] uppercase tracking-wide">{label}</span>
      <span className="ml-auto truncate font-medium text-sm tabular-nums">{value}</span>
      {sub && <span className="truncate text-base-content/50 text-[10px] tabular-nums">{sub}</span>}
    </div>
  );
}

/** The "System" widget: host CPU load, memory, disk, load average and uptime. */
export function SystemWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const resources = config.resources === "charts" ? "charts" : "numbers";
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [history, setHistory] = useState<SystemPoint[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/system");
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
  }, []);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 3000);
    return () => window.clearInterval(id);
  }, [load]);

  if (error || !stats) {
    return (
      <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
        {t("system.loading")}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-2 p-2">
      {resources === "charts" ? (
        <div className="flex flex-col gap-2">
          <Sparkline
            points={history.map((point) => point.cpuPercent)}
            label={t("system.cpu")}
            value={`${stats.cpuPercent.toFixed(1)}%`}
            sub={`${stats.cpus} ${t("system.cores")}`}
          />
          <Sparkline
            points={history.map((point) => point.memPercent)}
            label={t("system.memory")}
            value={formatBytes(stats.memUsed)}
            sub={`/ ${formatBytes(stats.memTotal)}`}
          />
          <Sparkline
            points={history.map((point) => point.diskPercent)}
            label={t("system.disk")}
            value={formatBytes(stats.diskUsed)}
            sub={`/ ${formatBytes(stats.diskTotal)}`}
          />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stat
            label={t("system.cpu")}
            value={`${stats.cpuPercent.toFixed(1)}%`}
            sub={`${stats.cpus} ${t("system.cores")}`}
            ratio={stats.cpuPercent}
          />
          <Stat
            label={t("system.memory")}
            value={formatBytes(stats.memUsed)}
            sub={`/ ${formatBytes(stats.memTotal)}`}
            ratio={stats.memPercent}
          />
          <Stat
            label={t("system.disk")}
            value={formatBytes(stats.diskUsed)}
            sub={`/ ${formatBytes(stats.diskTotal)}`}
            ratio={stats.diskPercent}
          />
        </div>
      )}

      <div className="mt-auto grid grid-cols-2 gap-2">
        <Tooltip label={t("system.loadHint")} className="min-w-0">
          <div className="flex min-w-0 items-baseline gap-1.5 rounded-box border border-base-300 bg-base-200/50 px-2 py-1.5">
            <span className="text-base-content/60 text-[10px] uppercase tracking-wide">
              {t("system.load")}
            </span>
            <span className="ml-auto font-medium text-sm tabular-nums">
              {stats.load1.toFixed(2)}
            </span>
            <span className="truncate text-base-content/50 text-[10px] tabular-nums">
              {stats.load5.toFixed(2)} · {stats.load15.toFixed(2)}
            </span>
          </div>
        </Tooltip>
        <InfoCard label={t("system.uptime")} value={formatUptime(stats.uptime)} />
      </div>
    </div>
  );
}
