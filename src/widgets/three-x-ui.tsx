"use client";

/**
 * HomeHub — the "3x-ui" widget: the panel's server snapshot over its inbounds.
 *
 * Data comes from /api/3x-ui (the panel credentials/token stay server-side); the widget
 * polls every thirty seconds. The snapshot shows Xray's state and whatever of CPU/memory/
 * disk the panel generation reports; each inbound row carries its protocol:port and
 * traffic counters where available.
 */

import { Globe } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { formatBytes } from "@/lib/format";
import { WidgetCaption } from "@/widgets/widget-caption";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

interface XuiStatus {
  cpuPercent: number | null;
  memUsed: number | null;
  memTotal: number | null;
  diskUsed: number | null;
  diskTotal: number | null;
  xrayState: string | null;
  xrayVersion: string | null;
  uptime: number | null;
  netUp: number | null;
  netDown: number | null;
}

interface XuiInbound {
  id: number | null;
  remark: string;
  tag: string;
  protocol: string;
  port: number | null;
  enable: boolean | null;
  up: number | null;
  down: number | null;
  total: number | null;
}

interface XuiData {
  status: XuiStatus;
  inbounds: XuiInbound[];
}

const POLL_MS = 30_000;

/** A metric card in the System widget's numbers style: label, value, optional sub and bar. */
function StatCard({
  label,
  value,
  sub,
  percent,
}: {
  label: string;
  value: string;
  sub?: string;
  percent?: number | null;
}) {
  return (
    <div className="flex min-w-0 flex-col rounded-box border border-base-300 bg-base-200/50 px-2 py-1.5">
      <span className="truncate text-[10px] text-base-content/60 uppercase tracking-wide">
        {label}
      </span>
      <span className="truncate font-medium text-sm tabular-nums">{value}</span>
      {sub && <span className="truncate text-[10px] text-base-content/50 tabular-nums">{sub}</span>}
      {percent !== null && percent !== undefined && (
        <span className="mt-1 block h-1 w-full overflow-hidden rounded-full bg-base-300">
          <span
            className={`block h-full ${percent >= 90 ? "bg-error" : percent >= 70 ? "bg-warning" : "bg-success"}`}
            style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
          />
        </span>
      )}
    </div>
  );
}

export function ThreeXuiWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";
  const title =
    typeof config.title === "string" && config.title ? config.title : t("widgetType.3x-ui");
  const showTitle = config.showTitle !== false;
  const showInbounds = config.showInbounds !== false;

  const [data, setData] = useState<XuiData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!connectionId) return;
    try {
      const res = await fetch(`/api/3x-ui?connectionId=${encodeURIComponent(connectionId)}`);
      const answer = (await res.json()) as XuiData & { message?: string };
      if (!res.ok) throw new Error(answer.message ?? "error");
      setData({
        status: answer.status,
        inbounds: Array.isArray(answer.inbounds) ? answer.inbounds : [],
      });
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [connectionId]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(id);
  }, [load]);

  const caption = (
    <WidgetCaption
      icon={<Globe className="size-4" />}
      title={title}
      showTitle={showTitle}
      onRefresh={load}
    />
  );

  if (!connectionId) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {t("xui.noConnection")}
        </p>
      </div>
    );
  }
  if (error && data === null) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {error}
        </p>
      </div>
    );
  }
  if (data === null) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <WidgetSkeleton rows={4} />
      </div>
    );
  }

  const { status, inbounds } = data;
  const memPercent =
    status.memUsed !== null && status.memTotal !== null && status.memTotal > 0
      ? (status.memUsed / status.memTotal) * 100
      : null;
  const diskPercent =
    status.diskUsed !== null && status.diskTotal !== null && status.diskTotal > 0
      ? (status.diskUsed / status.diskTotal) * 100
      : null;
  const xrayRunning = status.xrayState !== null && /run|start|active/i.test(status.xrayState);

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      {caption}
      <div className="flex shrink-0 flex-col gap-1 px-1">
        <p className="flex items-center gap-2 text-xs">
          <span
            className={`size-2 shrink-0 rounded-full ${status.xrayState === null ? "bg-base-content/30" : xrayRunning ? "bg-success" : "bg-error"}`}
            aria-hidden
          />
          <span className="text-base-content/70">
            Xray{status.xrayVersion ? ` ${status.xrayVersion}` : ""}
            {status.xrayState ? ` · ${status.xrayState}` : ""}
          </span>
        </p>
        <div className="grid grid-cols-3 gap-1.5">
          {status.cpuPercent !== null && (
            <StatCard
              label="CPU"
              value={`${Math.round(status.cpuPercent)}%`}
              percent={status.cpuPercent}
            />
          )}
          {memPercent !== null && (
            <StatCard
              label={t("xui.memory")}
              value={`${Math.round(memPercent)}%`}
              sub={
                status.memUsed !== null && status.memTotal !== null
                  ? `${formatBytes(status.memUsed, locale)} / ${formatBytes(status.memTotal, locale)}`
                  : undefined
              }
              percent={memPercent}
            />
          )}
          {diskPercent !== null && (
            <StatCard
              label={t("xui.disk")}
              value={`${Math.round(diskPercent)}%`}
              sub={
                status.diskUsed !== null && status.diskTotal !== null
                  ? `${formatBytes(status.diskUsed, locale)} / ${formatBytes(status.diskTotal, locale)}`
                  : undefined
              }
              percent={diskPercent}
            />
          )}
        </div>
      </div>
      {showInbounds &&
        (inbounds.length === 0 ? (
          <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
            {t("xui.empty")}
          </p>
        ) : (
          <ul className="min-h-0 flex-1 overflow-auto pr-0.5">
            {inbounds.map((inbound) => (
              <li
                key={inbound.id ?? `${inbound.remark}-${inbound.port}`}
                className="flex items-center gap-2 rounded-field px-1 py-1 hover:bg-base-200/60"
              >
                <span
                  className={`size-2 shrink-0 rounded-full ${inbound.enable === null ? "bg-base-content/30" : inbound.enable ? "bg-success" : "bg-base-content/30"}`}
                  aria-hidden
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm">
                    {inbound.remark || inbound.tag || (inbound.port ? `:${inbound.port}` : "—")}
                  </span>
                  {(inbound.up !== null || inbound.down !== null) && (
                    <span className="truncate text-[10px] text-base-content/50 tabular-nums">
                      ↑ {inbound.up !== null ? formatBytes(inbound.up, locale) : "0"} · ↓{" "}
                      {inbound.down !== null ? formatBytes(inbound.down, locale) : "0"}
                    </span>
                  )}
                </span>
                <span className="shrink-0 rounded bg-base-200 px-1.5 py-0.5 font-mono text-[10px] text-base-content/70">
                  {[inbound.protocol, inbound.port ? `:${inbound.port}` : ""]
                    .filter(Boolean)
                    .join(" ")}
                </span>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
