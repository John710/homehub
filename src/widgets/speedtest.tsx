"use client";

/**
 * HomeHub — the "Speedtest" widget: measure this server's uplink on demand.
 *
 * The button POSTs /api/speedtest (the measurement runs server-side against Cloudflare's
 * edge, a few seconds), shows ping/download/upload as System-style metric cards and
 * persists the last result into the widget config so it survives a reload.
 */

import { Gauge } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { WidgetCaption } from "@/widgets/widget-caption";

interface SpeedResult {
  pingMs: number | null;
  downMbps: number | null;
  upMbps: number | null;
  provider?: string;
  at: number;
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex min-w-0 flex-col rounded-box border border-base-300 bg-base-200/50 px-2 py-1.5">
      <span className="truncate text-[10px] text-base-content/60 uppercase tracking-wide">
        {label}
      </span>
      <span className="truncate font-medium text-base tabular-nums">{value}</span>
      {sub && <span className="truncate text-[10px] text-base-content/50 tabular-nums">{sub}</span>}
    </div>
  );
}

export function SpeedtestWidget({ config, id }: { config: Record<string, unknown>; id?: string }) {
  const t = useTranslations();
  const locale = useLocale();
  const title =
    typeof config.title === "string" && config.title ? config.title : t("widgetType.speedtest");
  const showTitle = config.showTitle !== false;
  const saved =
    config.lastResult !== null && typeof config.lastResult === "object"
      ? (config.lastResult as SpeedResult)
      : null;

  const [result, setResult] = useState<SpeedResult | null>(saved);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    if (running) return;
    setRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/speedtest", { method: "POST" });
      const data = (await res.json()) as SpeedResult & { message?: string };
      if (!res.ok) throw new Error(data.message ?? "error");
      setResult(data);
      if (id) {
        // Persist into the widget config so the last measurement survives a reload.
        void fetch(`/api/widgets/${id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ config: { ...config, lastResult: data } }),
        }).catch(() => {});
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
    }
  }

  const fmtMbps = (v: number | null) =>
    v === null ? "—" : v >= 100 ? String(Math.round(v)) : v.toFixed(1);

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      <WidgetCaption
        icon={<Gauge className="size-4" />}
        title={title}
        showTitle={showTitle}
        onRefresh={run}
      />
      <div className="grid grid-cols-3 gap-1.5">
        <StatCard
          label={t("speedtest.ping")}
          value={result?.pingMs != null ? `${Math.round(result.pingMs)}` : "—"}
          sub={result?.pingMs != null ? "ms" : undefined}
        />
        <StatCard
          label={t("speedtest.download")}
          value={result?.downMbps != null ? fmtMbps(result.downMbps) : "—"}
          sub={result?.downMbps != null ? "Mbps ↓" : undefined}
        />
        <StatCard
          label={t("speedtest.upload")}
          value={result?.upMbps != null ? fmtMbps(result.upMbps) : "—"}
          sub={result?.upMbps != null ? "Mbps ↑" : undefined}
        />
      </div>
      {result && (
        <p className="px-1 text-[11px] text-base-content/50">
          {t("speedtest.lastMeasured")}:{" "}
          {new Date(result.at).toLocaleString(locale, {
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          })}
          {result.provider ? ` · ${result.provider}` : ""}
        </p>
      )}
      {error && <p className="px-1 text-error text-xs">{error}</p>}
      <button
        type="button"
        className="btn btn-primary btn-sm mt-auto"
        disabled={running}
        onClick={() => void run()}
      >
        <Gauge className="size-4" />
        {running ? t("speedtest.running") : t("speedtest.run")}
      </button>
    </div>
  );
}
