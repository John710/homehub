"use client";

/**
 * HomeHub — the "Proxmox" widget: the cluster's nodes with their guests under them.
 *
 * Data comes from /api/proxmox (the token stays server-side); the widget polls every
 * thirty seconds. Node status and the guests’ CPU and memory usage appear in grouped tables.
 */

import { Server } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import type { ProxmoxResource } from "@/lib/proxmox";
import { WidgetCaption } from "@/widgets/widget-caption";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

const POLL_MS = 30_000;

function StatusDot({ status, showLabel = false }: { status: string; showLabel?: boolean }) {
  const t = useTranslations("proxmox.status");
  const state =
    status === "online" || status === "offline" || status === "running" || status === "stopped"
      ? status
      : "unknown";
  const color =
    state === "online" || state === "running"
      ? "bg-success"
      : state === "offline"
        ? "bg-error"
        : "bg-base-content/40";
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5">
      <span className={`size-2 rounded-full ${color}`} aria-hidden />
      <span className={showLabel ? "text-xs" : "sr-only"}>{t(state)}</span>
    </span>
  );
}

function GuestList({ guests }: { guests: ProxmoxResource[] }) {
  const t = useTranslations("proxmox");
  return (
    <table className="w-full table-fixed text-left">
      <thead className="border-base-300 border-b text-base-content/60 text-xs">
        <tr>
          <th scope="col" className="px-2.5 py-1 font-medium">
            {t("guest")}
          </th>
          <th scope="col" className="w-12 py-1 text-right font-medium">
            {t("rrdCpu")}
          </th>
          <th scope="col" className="w-24 px-2.5 py-1 text-right font-medium">
            {t("rrdMem")}
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-base-300/70">
        {guests.map((guest) => {
          const memory =
            guest.mem !== null && guest.maxmem !== null && guest.maxmem > 0
              ? Math.round((guest.mem / guest.maxmem) * 100)
              : null;
          return (
            <tr key={guest.id || guest.name}>
              <th scope="row" className="px-2.5 py-1.5 text-sm font-medium">
                <span className="flex items-center gap-2">
                  <StatusDot status={guest.status} />
                  <span className="truncate">{guest.name}</span>
                </span>
              </th>
              <td className="py-1.5 text-right text-xs tabular-nums">
                {guest.cpu === null ? "—" : `${Math.round(guest.cpu * 100)}%`}
              </td>
              <td className="px-2.5 py-1.5 text-right text-xs tabular-nums">
                <span className="flex items-center justify-end gap-1.5">
                  {memory !== null && (
                    <span className="h-1 w-8 overflow-hidden rounded-full bg-base-300" aria-hidden>
                      <span
                        className={`block h-full ${memory >= 90 ? "bg-error" : memory >= 70 ? "bg-warning" : "bg-success"}`}
                        style={{ width: `${Math.max(0, Math.min(100, memory))}%` }}
                      />
                    </span>
                  )}
                  <span className="min-w-[4ch]">{memory === null ? "—" : `${memory}%`}</span>
                </span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function ProxmoxWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";
  const title =
    typeof config.title === "string" && config.title ? config.title : t("widgetType.proxmox");
  const showTitle = config.showTitle !== false;
  const showGuests = config.showGuests !== false;

  const [resources, setResources] = useState<ProxmoxResource[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!connectionId) return;
    try {
      const res = await fetch(`/api/proxmox?connectionId=${encodeURIComponent(connectionId)}`);
      const data = (await res.json()) as { resources?: ProxmoxResource[]; message?: string };
      if (!res.ok) throw new Error(data.message ?? "error");
      setResources(Array.isArray(data.resources) ? data.resources : []);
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
      icon={<Server className="size-4" />}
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
          {t("proxmox.noConnection")}
        </p>
      </div>
    );
  }
  if (error && resources === null) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {error}
        </p>
      </div>
    );
  }
  if (resources === null) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <WidgetSkeleton rows={4} />
      </div>
    );
  }

  const nodes = resources.filter((r) => r.kind === "node");
  const guests = resources.filter((r) => r.kind === "vm" || r.kind === "lxc");
  const guestsOf = (nodeName: string) => guests.filter((g) => g.node === nodeName);
  const orphans = guests.filter((g) => !nodes.some((n) => n.name === g.node));

  return (
    <div className="flex h-full min-h-0 flex-col gap-1">
      {caption}
      {nodes.length === 0 && (!showGuests || orphans.length === 0) ? (
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {t("proxmox.empty")}
        </p>
      ) : (
        <div className="min-h-0 flex-1 space-y-2 overflow-auto">
          {nodes.map((node) => {
            const mine = guestsOf(node.name);
            return (
              <div
                key={node.id || node.name}
                className="overflow-hidden rounded-box border border-base-300"
              >
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-base-200/50 px-2.5 py-1.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <Server className="size-4 shrink-0 text-base-content/60" aria-hidden />
                    <span className="truncate font-semibold text-sm">{node.name}</span>
                  </div>
                  <div className="flex items-center gap-2 text-base-content/70">
                    {showGuests && (
                      <span className="text-xs">
                        {t("proxmox.guestsCount", { count: mine.length })}
                      </span>
                    )}
                    <span className="inline-flex rounded-full bg-base-300/60 px-2 py-0.5">
                      <StatusDot status={node.status} showLabel />
                    </span>
                  </div>
                </div>
                {showGuests && mine.length > 0 && <GuestList guests={mine} />}
              </div>
            );
          })}
          {showGuests && orphans.length > 0 && (
            <div className="overflow-hidden rounded-box border border-base-300">
              <GuestList guests={orphans} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
