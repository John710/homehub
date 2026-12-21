"use client";

/**
 * HomeHub — the second 3x-ui widget: traffic and connection charts over time.
 *
 * Polls /api/3x-ui every five seconds and keeps a rolling window of samples: the total
 * throughput chart (with sent/received rates and the window average) and the connection
 * count chart (TCP/UDP now). Cumulative totals come from the panel's own counters.
 */

import { Globe } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { formatBytes } from "@/lib/format";
import { useServiceData } from "@/lib/use-service-data";
import { Sparkline } from "@/widgets/sparkline";
import { WidgetCaption, WidgetFreshness } from "@/widgets/widget-caption";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

interface XuiStatus {
  netUp: number | null;
  netDown: number | null;
  totalSent: number | null;
  totalReceived: number | null;
  tcpCount: number | null;
  udpCount: number | null;
  uptime: number | null;
}

interface Sample {
  totalSpeed: number;
  connections: number;
}

const POLL_MS = 5_000;
const MAX_SAMPLES = 60;

export function ThreeXuiStatsWidget({ config }: { config: Record<string, unknown> }) {
  const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";
  return <ThreeXuiHistory key={connectionId} config={config} connectionId={connectionId} />;
}

function ThreeXuiHistory({
  config,
  connectionId,
}: {
  config: Record<string, unknown>;
  connectionId: string;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const title =
    typeof config.title === "string" && config.title ? config.title : t("widgetType.3x-ui-stats");
  const showTitle = config.showTitle !== false;

  const url = connectionId
    ? `/api/3x-ui?kind=status&connectionId=${encodeURIComponent(connectionId)}`
    : null;
  const { data, error, load } = useServiceData<{ status: XuiStatus }>(url, POLL_MS);
  const status = data?.status ?? null;
  const [samples, setSamples] = useState<Sample[]>([]);

  useEffect(() => {
    if (!status || status.netUp === null || status.netDown === null) return;
    const totalSpeed = status.netUp + status.netDown;
    const connections = (status.tcpCount ?? 0) + (status.udpCount ?? 0);
    setSamples((prev) => [...prev, { totalSpeed, connections }].slice(-MAX_SAMPLES));
  }, [status]);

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
  if (error && status === null) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {error}
        </p>
      </div>
    );
  }
  if (status === null) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <WidgetSkeleton rows={4} />
      </div>
    );
  }

  const rate = (bytes: number) => `${formatBytes(bytes, locale)}/s`;
  const speeds = samples.map((s) => s.totalSpeed);
  const average = speeds.length > 0 ? speeds.reduce((sum, v) => sum + v, 0) / speeds.length : null;
  const tcp = status.tcpCount;
  const udp = status.udpCount;
  const hasTraffic = status.netUp !== null && status.netDown !== null;
  const hasTotals = status.totalSent !== null && status.totalReceived !== null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      {caption}
      <WidgetFreshness stale={Boolean(error)} />
      <Sparkline
        label={t("xui.trafficTitle")}
        value={hasTraffic ? rate((status.netUp ?? 0) + (status.netDown ?? 0)) : "—"}
        sub={average !== null ? t("xui.average", { value: rate(average) }) : undefined}
        points={speeds}
        svgClassName="block h-6 w-full"
      />
      <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-1 text-xs">
        <span>
          <span className="text-base-content/60">{t("xui.sent")}: </span>
          <span className="font-medium tabular-nums">
            {status.netUp !== null ? rate(status.netUp) : "—"}
          </span>
        </span>
        <span>
          <span className="text-base-content/60">{t("xui.received")}: </span>
          <span className="font-medium tabular-nums">
            {status.netDown !== null ? rate(status.netDown) : "—"}
          </span>
        </span>
        {hasTotals && (
          <span className="text-base-content/50 tabular-nums">
            {t("xui.totals", {
              sent: formatBytes(status.totalSent ?? 0, locale),
              received: formatBytes(status.totalReceived ?? 0, locale),
            })}
          </span>
        )}
      </p>
      <Sparkline
        label={t("xui.connectionsTitle")}
        value={tcp !== null && udp !== null ? String(tcp + udp) : tcp !== null ? String(tcp) : "—"}
        sub={
          tcp !== null || udp !== null
            ? `${t("xui.tcp")} ${tcp ?? "—"} · ${t("xui.udp")} ${udp ?? "—"}`
            : undefined
        }
        points={samples.map((s) => s.connections)}
        svgClassName="block h-6 w-full"
      />
      {!hasTraffic && samples.length === 0 && (
        <p className="px-1 text-center text-base-content/50 text-xs">{t("xui.noTrafficData")}</p>
      )}
    </div>
  );
}
