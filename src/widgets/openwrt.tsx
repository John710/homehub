"use client";

/**
 * HomeHub — the "OpenWrt" widget: the router's board line and who is on its LAN right now.
 *
 * Data comes from /api/openwrt (ubus behind the connection's root password); the widget
 * polls once a minute. Each DHCP lease is one row: hostname (or MAC) and its address.
 */

import { Router } from "lucide-react";
import { useTranslations } from "next-intl";
import { useServiceData } from "@/lib/use-service-data";
import { WidgetCaption, WidgetFreshness } from "@/widgets/widget-caption";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

interface Lease {
  mac: string;
  ip: string;
  hostname: string;
}

interface OpenwrtData {
  board: { hostname: string; model: string; uptime: number | null };
  leases: Lease[];
}

const POLL_MS = 60_000;

type Translator = (key: string, values?: Record<string, string | number>) => string;

function formatUptime(seconds: number, t: Translator): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return t("system.uptimeDaysHours", { days, hours });
  if (hours > 0) return t("system.uptimeHours", { hours, minutes });
  return t("system.uptimeMinutes", { minutes });
}

export function OpenwrtWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";
  const title =
    typeof config.title === "string" && config.title ? config.title : t("widgetType.openwrt");
  const showTitle = config.showTitle !== false;

  const url = connectionId ? `/api/openwrt?connectionId=${encodeURIComponent(connectionId)}` : null;
  const { data, error, load } = useServiceData<OpenwrtData>(url, POLL_MS);

  const caption = (
    <WidgetCaption
      icon={<Router className="size-4" />}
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
          {t("openwrt.noConnection")}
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

  const leases = data.leases ?? [];
  const subtitle = [
    data.board?.hostname,
    data.board?.model,
    data.board?.uptime != null ? formatUptime(data.board.uptime, t) : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex h-full min-h-0 flex-col gap-1">
      {caption}
      <WidgetFreshness stale={Boolean(error)} />
      {subtitle && <p className="truncate px-1 text-[11px] text-base-content/50">{subtitle}</p>}
      {leases.length === 0 ? (
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {t("openwrt.empty")}
        </p>
      ) : (
        <>
          <p className="px-1 pt-0.5 font-medium text-[11px] text-base-content/50 uppercase tracking-wide">
            {t("openwrt.devices")} · {leases.length}
          </p>
          <ul className="min-h-0 flex-1 overflow-auto pr-0.5">
            {leases.map((lease) => (
              <li
                key={lease.mac || lease.ip}
                className="flex items-center gap-2 rounded-field px-1 py-1 hover:bg-base-200/60"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium text-sm">
                    {lease.hostname || lease.mac || lease.ip}
                  </span>
                  {lease.hostname && (
                    <span className="truncate font-mono text-[10px] text-base-content/45">
                      {lease.mac}
                    </span>
                  )}
                </span>
                {lease.ip && (
                  <span className="shrink-0 rounded bg-base-200 px-1.5 py-0.5 font-mono text-[11px] tabular-nums">
                    {lease.ip}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
