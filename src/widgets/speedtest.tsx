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
import { Sparkline } from "@/widgets/sparkline";
import { WidgetCaption } from "@/widgets/widget-caption";

interface SpeedResult {
  pingMs: number | null;
  downMbps: number | null;
  upMbps: number | null;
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
      {/* Like the System widget's charts mode: one chart card per metric, its current
          value in the card head. With under two measurements there is nothing to draw,
          so the plain number cards stay. */}
      {results.length > 1 ? (
        <div className="flex flex-col gap-1">
          <Sparkline
            label={t("speedtest.download")}
            value={latest?.downMbps != null ? `${fmtMbps(latest.downMbps)} Mbps` : "—"}
            sub="↓"
            points={results.map((r) => r.downMbps ?? 0)}
            svgClassName="block h-3 w-full"
          />
          <Sparkline
            label={t("speedtest.upload")}
            value={latest?.upMbps != null ? `${fmtMbps(latest.upMbps)} Mbps` : "—"}
            sub="↑"
            points={results.map((r) => r.upMbps ?? 0)}
            svgClassName="block h-3 w-full"
          />
          <Sparkline
            label={t("speedtest.ping")}
            value={latest?.pingMs != null ? `${Math.round(latest.pingMs)} ms` : "—"}
            points={results.map((r) => r.pingMs ?? 0)}
            svgClassName="block h-3 w-full"
          />
        </div>
      ) : (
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
