"use client";

/**
 * HomeHub — the "Proxmox" widget: the cluster's nodes with their guests under them.
 *
 * Data comes from /api/proxmox (the token stays server-side); the widget polls every
 * thirty seconds. A node or guest dot is green while it runs, red otherwise, with a
 * compact CPU/memory bar per guest where the cluster reports it.
 */

import { Server } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { WidgetCaption } from "@/widgets/widget-caption";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

interface ProxmoxResource {
  kind: string;
  id: string;
  name: string;
  node: string;
  status: string;
  cpu: number | null;
  mem: number | null;
  maxmem: number | null;
  disk: number | null;
  maxdisk: number | null;
  uptime: number | null;
}

const POLL_MS = 30_000;

function StatusDot({ running }: { running: boolean }) {
  return (
    <span
      className={`size-2 shrink-0 rounded-full ${running ? "bg-success" : "bg-error"}`}
      aria-hidden
    />
  );
}

function GuestRow({ guest }: { guest: ProxmoxResource }) {
  const memPercent =
    guest.mem !== null && guest.maxmem !== null && guest.maxmem > 0
      ? Math.round((guest.mem / guest.maxmem) * 100)
      : null;
  return (
    <li className="py-0.5">
      <div className="flex items-center gap-2">
        <StatusDot running={guest.status === "running"} />
        <span className="min-w-0 flex-1 truncate text-sm">{guest.name}</span>
        {guest.cpu !== null && (
          <span className="shrink-0 text-[11px] text-base-content/60 tabular-nums">
            CPU{" "}
            <span className="font-medium text-base-content">{Math.round(guest.cpu * 100)}%</span>
          </span>
        )}
      </div>
      {memPercent !== null && (
        <div className="flex items-center gap-1.5 pt-0.5 pl-4">
          <span className="shrink-0 text-[9px] text-base-content/45 uppercase tracking-wide">
            MEM
          </span>
          <span className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-base-300">
            <span
              className={`block h-full ${memPercent >= 90 ? "bg-error" : memPercent >= 70 ? "bg-warning" : "bg-success"}`}
              style={{ width: `${Math.min(100, memPercent)}%` }}
            />
          </span>
          <span className="shrink-0 text-[11px] text-base-content/60 tabular-nums">
            {memPercent}%
          </span>
        </div>
      )}
    </li>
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
      {resources.length === 0 ? (
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {t("proxmox.empty")}
        </p>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto pr-0.5">
          {nodes.map((node) => {
            const mine = guestsOf(node.name);
            return (
              <div key={node.id || node.name} className="mb-1.5">
                <p className="flex items-center gap-2 rounded-field bg-base-200/50 px-1.5 py-1">
                  <StatusDot running={node.status === "running"} />
                  <span className="min-w-0 flex-1 truncate font-medium text-sm">{node.name}</span>
                  {showGuests && mine.length > 0 && (
                    <span className="shrink-0 text-[11px] text-base-content/50">
                      {t("proxmox.guestsCount", { count: mine.length })}
                    </span>
                  )}
                </p>
                {showGuests && mine.length > 0 && (
                  <ul className="ml-4 border-base-300 border-l pl-2">
                    {mine.map((guest) => (
                      <GuestRow key={guest.id || guest.name} guest={guest} />
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
          {showGuests && orphans.length > 0 && (
            <ul className="ml-4 border-base-300 border-l pl-2">
              {orphans.map((guest) => (
                <GuestRow key={guest.id || guest.name} guest={guest} />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
