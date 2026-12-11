"use client";

/**
 * HomeHub — the "OpenWrt" widget: the router's board line and who is on its LAN right now.
 *
 * Data comes from /api/openwrt (ubus behind the connection's root password); the widget
 * polls once a minute. Each DHCP lease is one row: hostname (or MAC) and its address.
 */

import { Router } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { WidgetCaption } from "@/widgets/widget-caption";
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

export function OpenwrtWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";
  const title =
    typeof config.title === "string" && config.title ? config.title : t("widgetType.openwrt");
  const showTitle = config.showTitle !== false;

  const [data, setData] = useState<OpenwrtData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!connectionId) return;
    try {
      const res = await fetch(`/api/openwrt?connectionId=${encodeURIComponent(connectionId)}`);
      const answer = (await res.json()) as OpenwrtData & { message?: string };
      if (!res.ok) throw new Error(answer.message ?? "error");
      setData({
        board: answer.board ?? { hostname: "", model: "", uptime: null },
        leases: Array.isArray(answer.leases) ? answer.leases : [],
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

  const subtitle = [data.board.hostname, data.board.model].filter(Boolean).join(" · ");

  return (
    <div className="flex h-full min-h-0 flex-col gap-1">
      {caption}
      {subtitle && <p className="truncate px-1 text-[11px] text-base-content/50">{subtitle}</p>}
      {data.leases.length === 0 ? (
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {t("openwrt.empty")}
        </p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-auto pr-0.5">
          {data.leases.map((lease) => (
            <li
              key={lease.mac || lease.ip}
              className="flex items-center gap-2 rounded-field px-1 py-1 hover:bg-base-200/60"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm">{lease.hostname || lease.mac || lease.ip}</span>
                {lease.hostname && (
                  <span className="truncate font-mono text-[10px] text-base-content/45">
                    {lease.mac}
                  </span>
                )}
              </span>
              {lease.ip && (
                <span className="shrink-0 font-mono text-xs text-base-content/70 tabular-nums">
                  {lease.ip}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
