"use client";

/**
 * HomeHub — the "Speedtest" widget: measure this server's uplink on demand (or on the
 * configured interval, by the server-side scheduler) and chart the history.
 *
 * The button POSTs /api/speedtest (the measurement runs server-side against Cloudflare's
 * edge, a few seconds); results persist in the widget config server-side, so the history
 * chart below survives reloads and keeps filling while the panel is closed.
 */

import { Gauge } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { WidgetCaption } from "@/widgets/widget-caption";

interface SpeedResult {
  pingMs: number | null;
  downMbps: number | null;
  upMbps: number | null;
  at: number;
}

/**
 * One shared history chart (download/upload/ping together), drawn a bit taller than the
 * System widget's per-metric sparklines. Each series is scaled to its own min/max,
 * so the ping line stays readable next to the throughput lines.
 */
function HistoryChart({
  results,
  labels,
}: {
  results: SpeedResult[];
  labels: { title: string; download: string; upload: string; ping: string };
}) {
  const width = 100;
  const height = 30;
  const series = [
    {
      key: "down",
      dotClass: "bg-success",
      strokeClass: "stroke-success",
      label: labels.download,
      values: results.map((r) => r.downMbps ?? 0),
    },
    {
      key: "up",
      dotClass: "bg-info",
      strokeClass: "stroke-info",
      label: labels.upload,
      values: results.map((r) => r.upMbps ?? 0),
    },
    {
      key: "ping",
      dotClass: "bg-warning",
      strokeClass: "stroke-warning",
      label: labels.ping,
      values: results.map((r) => r.pingMs ?? 0),
    },
  ];
  const pathOf = (values: number[]) => {
    if (values.length < 2) return "";
    const min = Math.min(...values);
    const max = Math.max(...values);
    const lo = max === min ? min - (Math.abs(min) || 1) : min;
    const hi = max === min ? max + (Math.abs(max) || 1) : max;
    return values
      .map((value, index) => {
        const x = (index / (values.length - 1)) * width;
        const y = height - ((value - lo) / (hi - lo)) * height;
        return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  };
  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-box border border-base-300 bg-base-200/50">
      <div className="flex items-center gap-2 px-2 pt-1 pb-0.5">
        <span className="truncate text-[10px] text-base-content/60 uppercase tracking-wide">
          {labels.title}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-2.5 text-[10px] text-base-content/60">
          {series.map((s) => (
            <span key={s.key} className="flex items-center gap-1">
              <span className={`size-2 rounded-full ${s.dotClass}`} aria-hidden />
              {s.label}
            </span>
          ))}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        aria-hidden="true"
        className="block h-10 w-full"
      >
        {series.map((s) => (
          <path
            key={s.key}
            d={pathOf(s.values)}
            fill="none"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
            className={s.strokeClass}
          />
        ))}
      </svg>
    </div>
  );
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

function initialResults(config: Record<string, unknown>): SpeedResult[] {
  const raw = Array.isArray(config.results) ? config.results : [];
  const out: SpeedResult[] = [];
  for (const entry of raw) {
    if (entry === null || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    if (typeof row.at !== "number") continue;
    out.push({
      pingMs: typeof row.pingMs === "number" ? row.pingMs : null,
      downMbps: typeof row.downMbps === "number" ? row.downMbps : null,
      upMbps: typeof row.upMbps === "number" ? row.upMbps : null,
      at: row.at,
    });
  }
  if (out.length > 0) return out;
  const last = config.lastResult;
  if (last !== null && typeof last === "object") {
    const row = last as Record<string, unknown>;
    if (typeof row.at === "number") {
      return [
        {
          pingMs: typeof row.pingMs === "number" ? row.pingMs : null,
          downMbps: typeof row.downMbps === "number" ? row.downMbps : null,
          upMbps: typeof row.upMbps === "number" ? row.upMbps : null,
          at: row.at,
        },
      ];
    }
  }
  return [];
}

export function SpeedtestWidget({ config, id }: { config: Record<string, unknown>; id?: string }) {
  const t = useTranslations();
  const locale = useLocale();
  const title =
    typeof config.title === "string" && config.title ? config.title : t("widgetType.speedtest");
  const showTitle = config.showTitle !== false;

  const [results, setResults] = useState<SpeedResult[]>(() => initialResults(config));
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    if (!id) return;
    try {
      const res = await fetch(`/api/speedtest?widgetId=${encodeURIComponent(id)}`);
      if (!res.ok) return;
      const data = (await res.json()) as { results?: SpeedResult[] };
      if (Array.isArray(data.results) && data.results.length > 0) setResults(data.results);
    } catch {
      // The next poll retries.
    }
  }, [id]);

  // Scheduled measurements land in the config server-side; pull them in once a minute.
  useEffect(() => {
    if (!id) return;
    const timer = window.setInterval(() => void loadHistory(), 60_000);
    return () => window.clearInterval(timer);
  }, [id, loadHistory]);

  async function run() {
    if (running) return;
    setRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/speedtest", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(id ? { widgetId: id } : {}),
      });
      const data = (await res.json()) as SpeedResult & {
        results?: SpeedResult[];
        message?: string;
      };
      if (!res.ok) throw new Error(data.message ?? "error");
      if (Array.isArray(data.results) && data.results.length > 0) {
        setResults(data.results);
      } else {
        setResults((prev) => [...prev, data].slice(-50));
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
    }
  }

  const latest = results[results.length - 1] ?? null;
  const fmtMbps = (v: number | null) =>
    v === null ? "—" : v >= 100 ? String(Math.round(v)) : v.toFixed(1);

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      <WidgetCaption
        icon={<Gauge className="size-4" />}
        title={title}
        showTitle={showTitle}
        onRefresh={loadHistory}
      />
      {/* The value cards always stay on top; the shared history chart sits below them. */}
      <div className="grid grid-cols-3 gap-1.5">
        <StatCard
          label={t("speedtest.ping")}
          value={latest?.pingMs != null ? `${Math.round(latest.pingMs)}` : "—"}
          sub={latest?.pingMs != null ? "ms" : undefined}
        />
        <StatCard
          label={t("speedtest.download")}
          value={latest ? fmtMbps(latest.downMbps) : "—"}
          sub={latest?.downMbps != null ? "Mbps ↓" : undefined}
        />
        <StatCard
          label={t("speedtest.upload")}
          value={latest ? fmtMbps(latest.upMbps) : "—"}
          sub={latest?.upMbps != null ? "Mbps ↑" : undefined}
        />
      </div>
      {results.length > 1 && (
        <HistoryChart
          results={results}
          labels={{
            title: t("speedtest.history"),
            download: t("speedtest.download"),
            upload: t("speedtest.upload"),
            ping: t("speedtest.ping"),
          }}
        />
      )}
      {latest && (
        <p className="px-1 text-[11px] text-base-content/50">
          {t("speedtest.lastMeasured")}:{" "}
          {new Date(latest.at).toLocaleString(locale, {
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          })}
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
