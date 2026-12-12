"use client";

/**
 * HomeHub — the "Speedtest" widget: internet measurements from a Speedtest Tracker
 * connection (the tracker runs the Ookla tests on its own schedule; HomeHub only reads
 * them back and can queue a manual run through the same API).
 */

import { Gauge } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { smoothChartPath } from "@/lib/chart-path";
import { useServiceData } from "@/lib/use-service-data";
import { WidgetCaption } from "@/widgets/widget-caption";

interface SpeedResult {
  id: number;
  pingMs: number | null;
  downMbps: number | null;
  upMbps: number | null;
  at: number;
  serverName: string;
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
  labels: { download: string; upload: string; ping: string };
}) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const width = 100;
  const height = 30;
  const fmtMbps = (v: number | null) =>
    v === null ? "—" : v >= 100 ? `${Math.round(v)} Mbps` : `${v.toFixed(1)} Mbps`;
  const lastPoint = results[results.length - 1];
  const series = [
    {
      key: "down",
      dotClass: "bg-success",
      strokeClass: "stroke-success",
      fillClass: "fill-success/10",
      label: labels.download,
      values: results.map((r) => r.downMbps ?? 0),
      format: (r: SpeedResult) => fmtMbps(r.downMbps),
      latest: lastPoint ? fmtMbps(lastPoint.downMbps) : "—",
    },
    {
      key: "up",
      dotClass: "bg-info",
      strokeClass: "stroke-info",
      fillClass: "fill-info/10",
      label: labels.upload,
      values: results.map((r) => r.upMbps ?? 0),
      format: (r: SpeedResult) => fmtMbps(r.upMbps),
      latest: lastPoint ? fmtMbps(lastPoint.upMbps) : "—",
    },
    {
      key: "ping",
      dotClass: "bg-warning",
      strokeClass: "stroke-warning",
      fillClass: "",
      label: labels.ping,
      values: results.map((r) => r.pingMs ?? 0),
      format: (r: SpeedResult) => (r.pingMs !== null ? `${Math.round(r.pingMs)} ms` : "—"),
      latest: lastPoint && lastPoint.pingMs !== null ? `${Math.round(lastPoint.pingMs)} ms` : "—",
    },
  ];
  const pointsOf = (values: number[]) => {
    if (values.length < 2) return [];
    const min = Math.min(...values);
    const max = Math.max(...values);
    const lo = max === min ? min - (Math.abs(min) || 1) : min;
    const hi = max === min ? max + (Math.abs(max) || 1) : max;
    return values.map((value, index) => ({
      x: (index / (values.length - 1)) * width,
      y: height - ((value - lo) / (hi - lo)) * height,
    }));
  };
  const pathOf = (values: number[]) => smoothChartPath(pointsOf(values));
  const hovered = hoverIndex !== null ? results[hoverIndex] : undefined;
  return (
    <div className="relative">
      <div className="flex min-w-0 flex-col overflow-hidden rounded-box border border-base-300 bg-base-200/50">
        <div className="flex items-center justify-end px-2 pt-1 pb-0.5">
          <span className="flex shrink-0 items-center gap-2.5 text-[10px] text-base-content/60">
            {series.map((s) => (
              <span key={s.key} className="flex items-center gap-1">
                <span className={`size-2 rounded-full ${s.dotClass}`} aria-hidden />
                {s.label}
                <span className="font-medium text-base-content/80 tabular-nums">{s.latest}</span>
              </span>
            ))}
          </span>
        </div>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: hover readout only, no interactive content inside */}
        <div
          className="relative"
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            if (!rect.width || results.length < 2) return;
            const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            setHoverIndex(Math.round(ratio * (results.length - 1)));
          }}
          onMouseLeave={() => setHoverIndex(null)}
        >
          <svg
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio="none"
            aria-hidden="true"
            className="block h-24 w-full"
          >
            {[0.25, 0.5, 0.75].map((f) => (
              <line
                key={f}
                x1={0}
                x2={width}
                y1={height * f}
                y2={height * f}
                className="stroke-base-content/10"
                strokeWidth={0.5}
                strokeDasharray="2 2"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {series.map((s) => {
              if (!s.fillClass || pointsOf(s.values).length < 2) return null;
              return (
                <path
                  key={`${s.key}-area`}
                  d={`${pathOf(s.values)} L${width},${height} L0,${height} Z`}
                  stroke="none"
                  className={s.fillClass}
                />
              );
            })}
            {series.map((s) => (
              <path
                key={s.key}
                d={pathOf(s.values)}
                fill="none"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                className={s.strokeClass}
              />
            ))}
          </svg>
          {hoverIndex === null &&
            series.map((s) => {
              const points = pointsOf(s.values);
              const point = points[points.length - 1];
              if (!point) return null;
              return (
                <span
                  key={s.key}
                  aria-hidden
                  className={`pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-1 ring-base-100 ${s.dotClass}`}
                  style={{
                    left: `${(point.x / width) * 100}%`,
                    top: `${(point.y / height) * 100}%`,
                  }}
                />
              );
            })}
          {hoverIndex !== null && hovered && (
            <>
              <span
                aria-hidden
                className="pointer-events-none absolute inset-y-0 w-px bg-base-content/40"
                style={{ left: `${(hoverIndex / (results.length - 1)) * 100}%` }}
              />
              {series.map((s) => {
                const point = pointsOf(s.values)[hoverIndex];
                if (!point) return null;
                return (
                  <span
                    key={s.key}
                    aria-hidden
                    className={`pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-1 ring-base-100 ${s.dotClass}`}
                    style={{
                      left: `${(point.x / width) * 100}%`,
                      top: `${(point.y / height) * 100}%`,
                    }}
                  />
                );
              })}
            </>
          )}
        </div>
      </div>
      {/* The readout floats above the card so the plaque never clips it. */}
      {hoverIndex !== null && hovered && (
        <span
          className={`pointer-events-none absolute -top-2 z-20 flex -translate-y-full flex-col gap-0.5 rounded-box border border-base-300 bg-base-100/95 px-2 py-1 text-[10px] shadow ${hoverIndex > results.length / 2 ? "right-1" : "left-1"}`}
        >
          {series.map((s) => (
            <span key={s.key} className="flex items-center gap-1.5 whitespace-nowrap">
              <span className={`size-2 shrink-0 rounded-full ${s.dotClass}`} aria-hidden />
              <span className="text-base-content/60">{s.label}:</span>
              <span className="font-medium tabular-nums">{s.format(hovered)}</span>
            </span>
          ))}
        </span>
      )}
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

export function SpeedtestWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const title =
    typeof config.title === "string" && config.title ? config.title : t("widgetType.speedtest");
  const showTitle = config.showTitle !== false;
  const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";

  const [runState, setRunState] = useState<{ baseline: number | null; deadline: number } | null>(
    null,
  );
  const [runError, setRunError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const request = useRef<AbortController | null>(null);
  const {
    data,
    error: loadError,
    load,
  } = useServiceData<{ results?: SpeedResult[] }>(
    connectionId ? `/api/speedtest-tracker?connectionId=${encodeURIComponent(connectionId)}` : null,
    runState ? 10_000 : 30_000,
  );
  const results = data?.results ?? [];
  const running = submitting || runState !== null;
  const error = runError || loadError;

  // biome-ignore lint/correctness/useExhaustiveDependencies: a run belongs to one connection
  useEffect(() => {
    setRunState(null);
    setRunError(null);
    setSubmitting(false);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [connectionId]);
  useEffect(() => {
    if (!runState) return;
    if (results[0] && results[0].id !== runState.baseline) {
      setRunState(null);
      return;
    }
    const timer = window.setTimeout(
      () => {
        setRunState(null);
        setRunError(t("speedtest.runTimeout"));
      },
      Math.max(0, runState.deadline - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [runState, results, t]);

  async function run() {
    if (running || request.current || !connectionId) return;
    const controller = new AbortController();
    request.current = controller;
    const baseline = results[0]?.id ?? null;
    setSubmitting(true);
    setRunError(null);
    try {
      const res = await fetch("/api/speedtest-tracker", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ connectionId }),
        signal: controller.signal,
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (controller.signal.aborted) return;
      if (!res.ok) throw new Error(body.message ?? "error");
      setRunState({ baseline, deadline: Date.now() + 120_000 });
    } catch (err) {
      if (!controller.signal.aborted) setRunError((err as Error).message);
    } finally {
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) setSubmitting(false);
    }
  }

  const latest = results[0] ?? null;
  const chronological = [...results].reverse();
  const fmtMbps = (v: number | null) =>
    v === null ? "—" : v >= 100 ? String(Math.round(v)) : v.toFixed(1);
  const averageOf = (values: Array<number | null>) => {
    const present = values.filter((v): v is number => v !== null);
    return present.length > 0 ? present.reduce((sum, v) => sum + v, 0) / present.length : null;
  };
  const averages =
    results.length > 1
      ? {
          down: averageOf(results.map((r) => r.downMbps)),
          up: averageOf(results.map((r) => r.upMbps)),
          ping: averageOf(results.map((r) => r.pingMs)),
        }
      : null;

  if (!connectionId) {
    return (
      <div className="flex h-full min-h-0 flex-col gap-1.5">
        <WidgetCaption
          icon={<Gauge className="size-4" />}
          title={title}
          showTitle={showTitle}
          onRefresh={() => void load()}
        />
        <p className="flex flex-1 items-center justify-center px-2 text-center text-sm text-base-content/60">
          {t("speedtest.noConnection")}
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      <WidgetCaption
        icon={<Gauge className="size-4" />}
        title={title}
        showTitle={showTitle}
        onRefresh={() => void load()}
      />
      {latest && (
        <p className="px-1 text-[10px] text-base-content/60">
          {latest.serverName || "Speedtest Tracker"}
        </p>
      )}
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
          results={chronological}
          labels={{
            download: t("speedtest.download"),
            upload: t("speedtest.upload"),
            ping: t("speedtest.ping"),
          }}
        />
      )}
      {averages && (
        <div className="rounded-box border border-base-300 bg-base-200/50 px-2 py-1.5">
          <div className="grid grid-cols-3 gap-2">
            {[
              {
                dotClass: "bg-success",
                label: t("speedtest.download"),
                value: averages.down !== null ? `${fmtMbps(averages.down)} Mbps` : "—",
              },
              {
                dotClass: "bg-info",
                label: t("speedtest.upload"),
                value: averages.up !== null ? `${fmtMbps(averages.up)} Mbps` : "—",
              },
              {
                dotClass: "bg-warning",
                label: t("speedtest.ping"),
                value: averages.ping !== null ? `${Math.round(averages.ping)} ms` : "—",
              },
            ].map((item) => (
              <div key={item.label} className="flex min-w-0 flex-col">
                <span className="flex items-center gap-1 truncate text-[10px] text-base-content/60">
                  <span className={`size-2 shrink-0 rounded-full ${item.dotClass}`} aria-hidden />
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="truncate font-medium text-sm tabular-nums">{item.value}</span>
              </div>
            ))}
          </div>
        </div>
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
