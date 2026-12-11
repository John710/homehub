"use client";

import {
  Check,
  Container as ContainerMark,
  Play,
  RotateCw,
  ScrollText,
  Square,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Modal } from "@/components/modal";
import { Tooltip } from "@/components/tooltip";
import { formatBytes } from "@/lib/format";
import { useDismissable } from "@/lib/use-dismissable";
import { ContainerLogs } from "@/widgets/container-logs";
import { Sparkline } from "@/widgets/sparkline";
import { WidgetCaption } from "@/widgets/widget-caption";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

interface ContainerItem {
  id: string;
  name?: string;
  description?: string;
  icon?: string;
  url?: string;
}

interface ContainerPort {
  privatePort: number;
  publicPort?: number;
  type: string;
}

interface ContainerInfo {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  created: number;
  ports: ContainerPort[];
}

interface StatsInfo {
  cpuPercent: number;
  memUsed: number;
  memLimit: number;
  memPercent: number;
}

const STATE_KEYS: Record<string, string> = {
  running: "container.state.running",
  exited: "container.state.exited",
  paused: "container.state.paused",
  restarting: "container.state.restarting",
  created: "container.state.created",
  dead: "container.state.dead",
};

function readItems(config: Record<string, unknown>): ContainerItem[] {
  return Array.isArray(config.items) ? (config.items as ContainerItem[]) : [];
}

function stateColor(state: string): string {
  switch (state) {
    case "running":
      return "bg-success";
    case "paused":
    case "restarting":
      return "bg-warning";
    case "exited":
    case "created":
    case "dead":
      return "bg-error";
    default:
      return "bg-base-content/40";
  }
}

/** The `docker pull` command for an image reference: as-is when tagged or digested, `:latest` when bare. */
function pullCommand(image: string): string {
  const ref = image.trim();
  if (!ref || ref.includes("@")) return `docker pull ${ref}`;
  const colon = ref.indexOf(":", ref.lastIndexOf("/") + 1);
  return colon === -1 ? `docker pull ${ref}:latest` : `docker pull ${ref}`;
}

/** Copies text to the clipboard (with a textarea fallback for non-secure contexts). */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

async function dockerOp(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await fetch("/api/docker", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(data.message ?? data.error ?? "error"));
  return data;
}

function ContainerIcon({ item, className }: { item: ContainerItem; className: string }) {
  const label = item.name || item.id;
  if (item.icon) {
    return (
      // biome-ignore lint/performance/noImgElement: our own route serves the image
      <img src={item.icon} alt="" className={`${className} rounded object-contain`} />
    );
  }
  return (
    <span className={`${className} flex items-center justify-center rounded bg-base-200 text-xs`}>
      {label.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** The actions of one container: start, stop, restart and its logs. */
function ContainerActionsMenu({
  pending,
  onAction,
  onLogs,
}: {
  pending: boolean;
  onAction: (action: "start" | "stop" | "restart") => void;
  onLogs: () => void;
}) {
  const t = useTranslations();
  const items = [
    { action: "start" as const, icon: <Play className="size-3.5" /> },
    { action: "stop" as const, icon: <Square className="size-3.5" /> },
    { action: "restart" as const, icon: <RotateCw className="size-3.5" /> },
  ];
  return (
    <div className="flex min-w-28 flex-col overflow-hidden rounded-box border border-base-300 bg-base-100 py-0.5 shadow-lg">
      {items.map(({ action, icon }) => (
        <button
          key={action}
          type="button"
          className="widget-no-drag flex items-center gap-2 px-2.5 py-1.5 text-left text-xs hover:bg-base-200"
          disabled={pending}
          onClick={() => onAction(action)}
        >
          {icon}
          {t(`container.${action}`)}
        </button>
      ))}
      <button
        type="button"
        className="widget-no-drag flex items-center gap-2 px-2.5 py-1.5 text-left text-xs hover:bg-base-200"
        disabled={pending}
        onClick={onLogs}
      >
        <ScrollText className="size-3.5" />
        {t("container.logs")}
      </button>
    </div>
  );
}

/** One tile of the grid mode; its state dot opens the container's actions menu. */
function GridTile({
  item,
  container,
  updateAvailable,
  image,
  stateLabel,
  pending,
  onAction,
  onLogs,
}: {
  item: ContainerItem;
  container: ContainerInfo | undefined;
  updateAvailable: boolean;
  /** The image reference as configured (its tag decides the copied pull command). */
  image: string;
  stateLabel: string;
  pending: boolean;
  onAction: (action: "start" | "stop" | "restart", container: ContainerInfo) => void;
  onLogs: (container: ContainerInfo) => void;
}) {
  const t = useTranslations();
  // The actions menu lives in a portal (fixed to the viewport), so it never clips at the grid's
  // edges — which means outside-click closing has to know about both the dot and the menu.
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const portalRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    },
    [],
  );
  const state = container?.state ?? "unknown";

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      const targetNode = event.target as Node;
      if (!anchorRef.current?.contains(targetNode) && !portalRef.current?.contains(targetNode)) {
        setOpen(false);
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    function onMove() {
      setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [open]);
  const inner = (
    <>
      <span className="relative">
        <ContainerIcon item={item} className="size-8" />
        {container ? (
          <div ref={anchorRef} className="absolute -right-0.5 -bottom-0.5 z-10">
            <Tooltip label={stateLabel}>
              <button
                type="button"
                aria-label={t("container.actions")}
                className="widget-no-drag flex size-4 items-center justify-center"
                disabled={pending}
                onClick={(event) => {
                  if (!open) {
                    const rect = event.currentTarget.getBoundingClientRect();
                    setMenuPos({
                      top: rect.bottom + 4,
                      right: window.innerWidth - rect.right,
                    });
                  }
                  setOpen((value) => !value);
                }}
              >
                <span
                  className={`inline-block h-2.5 w-2.5 rounded-full ring-2 ring-base-100 ${stateColor(state)}`}
                />
              </button>
            </Tooltip>
            {open &&
              menuPos &&
              createPortal(
                <div
                  ref={portalRef}
                  className="fixed z-50"
                  style={{ top: menuPos.top, right: menuPos.right }}
                >
                  <ContainerActionsMenu
                    pending={pending}
                    onAction={(action) => {
                      close();
                      onAction(action, container);
                    }}
                    onLogs={() => {
                      close();
                      onLogs(container);
                    }}
                  />
                </div>,
                document.body,
              )}
          </div>
        ) : (
          <Tooltip label={stateLabel} className="absolute -right-0.5 -bottom-0.5 inline-flex">
            <span
              className={`inline-block h-2.5 w-2.5 rounded-full ring-2 ring-base-100 ${stateColor(state)}`}
            />
          </Tooltip>
        )}
        {updateAvailable && image && (
          <Tooltip
            label={copied ? t("container.copied") : t("container.copyPull")}
            className="absolute -top-0.5 -right-0.5 inline-flex"
          >
            <button
              type="button"
              aria-label={t("container.copyPull")}
              className={`widget-no-drag flex size-3.5 items-center justify-center rounded-full ring-2 ring-base-100 ${copied ? "bg-success" : "bg-warning"}`}
              onClick={async (event) => {
                event.preventDefault();
                event.stopPropagation();
                if (await copyText(pullCommand(image))) {
                  setCopied(true);
                  if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
                  copyTimer.current = window.setTimeout(() => setCopied(false), 2000);
                }
              }}
            >
              {copied ? (
                <Check className="size-2.5 text-white" />
              ) : (
                <span className="inline-block h-2.5 w-2.5 rounded-full" />
              )}
            </button>
          </Tooltip>
        )}
      </span>
      <span className="line-clamp-2 text-xs">{item.name || container?.name || item.id}</span>
    </>
  );
  const tileClass =
    "widget-no-drag relative flex h-full flex-col items-center justify-center gap-1 rounded-field p-1 text-center";
  return (
    <div className="relative">
      {item.url ? (
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className={`${tileClass} hover:bg-base-200`}
        >
          {inner}
        </a>
      ) : (
        <div className={tileClass}>{inner}</div>
      )}
    </div>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex min-w-0 flex-col rounded-box border border-base-300 bg-base-200/50 px-2 py-1.5">
      <span className="text-base-content/60 text-[10px] uppercase tracking-wide">{label}</span>
      <span className="truncate font-medium text-sm tabular-nums">{value}</span>
      {sub && <span className="truncate text-base-content/50 text-[10px]">{sub}</span>}
    </div>
  );
}

/** "Containers" widget: one container as a card or several as icons. */
export function ContainerWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const connectionId =
    typeof config.connectionId === "string" && config.connectionId ? config.connectionId : "";
  const mode = config.mode === "grid" ? "grid" : "single";
  const resources = config.resources === "charts" ? "charts" : "numbers";
  const items = readItems(config);
  const target = items[0];

  const [containers, setContainers] = useState<ContainerInfo[]>([]);
  const [stats, setStats] = useState<StatsInfo | null>(null);
  const [history, setHistory] = useState<
    Array<{ cpuPercent: number; memPercent: number; at: number }>
  >([]);
  const [updates, setUpdates] = useState<Record<string, { available: boolean; image: string }>>({});
  const [copiedBanner, setCopiedBanner] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [logsText, setLogsText] = useState<string | null>(null);
  const [logsTarget, setLogsTarget] = useState<{ id: string; name: string } | null>(null);
  const title = typeof config.title === "string" ? config.title : "";
  const showTitle = config.showTitle !== false;
  const { open: menuOpen, toggle: toggleMenu, close: closeMenu, ref: menuRef } = useDismissable();
  // Containers for which a check already ran in this session (so we do not hammer the registry).
  const checkedRef = useRef<Set<string>>(new Set());

  const stateText = (state: string) => t(STATE_KEYS[state] ?? "container.state.unknown");

  const findContainer = useCallback(
    (item: ContainerItem) =>
      containers.find((c) => c.id === item.id || c.name === item.id || c.name === item.name),
    [containers],
  );

  const refresh = useCallback(async () => {
    if (!connectionId) {
      setError("no-connection");
      return;
    }
    try {
      const data = await dockerOp({ connectionId, op: "list" });
      const list = (data.containers as ContainerInfo[]) ?? [];
      setContainers(list);
      setError(null);

      // Statistics (single-container mode).
      if (mode === "single" && target) {
        const found =
          list.find((c) => c.id === target.id || c.name === target.id || c.name === target.name) ??
          null;
        if (found && found.state === "running") {
          const s = await dockerOp({ connectionId, op: "stats", id: target.id });
          setStats((s.stats as StatsInfo) ?? null);
          setHistory(
            (s.history as Array<{ cpuPercent: number; memPercent: number; at: number }>) ?? [],
          );
        } else {
          setStats(null);
        }
      }

      // Stored update checks.
      const ids = items.map((item) => item.id);
      const updateData = await dockerOp({ connectionId, op: "updates", ids });
      const rows =
        (updateData.updates as Array<{
          containerId: string;
          updateAvailable: boolean;
          image?: string;
        }>) ?? [];
      const map: Record<string, { available: boolean; image: string }> = {};
      const present = new Set<string>();
      for (const row of rows) {
        map[row.containerId] = { available: row.updateAvailable, image: row.image ?? "" };
        present.add(row.containerId);
      }
      setUpdates((prev) => ({ ...prev, ...map }));

      // No result — we run a check (for example, a widget was just added).
      for (const id of ids) {
        if (present.has(id) || checkedRef.current.has(id)) continue;
        checkedRef.current.add(id);
        try {
          const r = await dockerOp({ connectionId, op: "update", id });
          const available = (r.update as { updateAvailable?: boolean } | undefined)
            ?.updateAvailable;
          if (typeof available === "boolean") {
            setUpdates((prev) => ({
              ...prev,
              [id]: { available, image: prev[id]?.image ?? "" },
            }));
          }
        } catch {
          // the registry is unavailable — leave it without a badge
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "error");
    } finally {
      setLoaded(true);
    }
  }, [connectionId, mode, target, items]);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), 30_000);
    return () => window.clearInterval(id);
  }, [refresh]);

  async function runAction(action: "start" | "stop" | "restart", container: ContainerInfo) {
    setPending(true);
    closeMenu();
    try {
      await dockerOp({ connectionId, op: "action", id: container.id, action });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "error");
    } finally {
      setPending(false);
    }
  }

  async function fetchLogsFor(logTarget: { id: string; name: string }) {
    try {
      const data = await dockerOp({ connectionId, op: "logs", id: logTarget.id });
      setLogsText(String(data.logs ?? ""));
    } catch (err) {
      setLogsText(err instanceof Error ? err.message : t("common.genericError"));
    }
  }

  function openLogsFor(logTarget: { id: string; name: string }) {
    setLogsTarget(logTarget);
    setLogsOpen(true);
    setLogsText(null);
    void fetchLogsFor(logTarget);
  }

  // Appends a streamed chunk to the held log text (capped, so an endless log stays bounded).
  const appendLogs = useCallback((text: string) => {
    setLogsText((prev) => {
      const next = (prev ?? "") + text;
      return next.length > 200_000 ? next.slice(-200_000) : next;
    });
  }, []);

  const logsModal = logsOpen && logsTarget && (
    <Modal
      title={`${t("container.logs")} · ${logsTarget.name}`}
      size="lg"
      onClose={() => setLogsOpen(false)}
    >
      {logsText === null ? (
        <p className="py-8 text-center text-base-content/60 text-sm">…</p>
      ) : (
        <ContainerLogs
          logs={logsText}
          name={logsTarget.name}
          onRefresh={() => fetchLogsFor(logsTarget)}
          streamUrl={`/api/docker/logs?connectionId=${encodeURIComponent(connectionId)}&id=${encodeURIComponent(logsTarget.id)}`}
          onAppend={appendLogs}
        />
      )}
    </Modal>
  );

  const caption = (
    <WidgetCaption
      icon={<ContainerMark className="size-4" aria-hidden="true" />}
      title={title || t("widgetType.container")}
      showTitle={showTitle}
      onRefresh={refresh}
    />
  );

  if (!connectionId) {
    return (
      <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
        {t("container.noConnection")}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
        {t("container.noItems")}
      </div>
    );
  }

  if (mode === "grid") {
    return (
      <div className="flex h-full flex-col gap-1 p-1">
        {caption}
        <div className="hh-links grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(72px,1fr))] content-start gap-1 overflow-auto">
          {items.map((item) => (
            <GridTile
              key={item.id}
              item={item}
              container={findContainer(item)}
              updateAvailable={Boolean(updates[item.id]?.available)}
              image={updates[item.id]?.image || findContainer(item)?.image || ""}
              stateLabel={stateText(findContainer(item)?.state ?? "unknown")}
              pending={pending}
              onAction={(action, containerFound) => void runAction(action, containerFound)}
              onLogs={(containerFound) => openLogsFor(containerFound)}
            />
          ))}
        </div>
        {logsModal}
      </div>
    );
  }

  if (!target) {
    return (
      <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
        {t("container.noItems")}
      </div>
    );
  }
  const container = findContainer(target);
  if (!loaded) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <div className="min-h-0 flex-1">
          <WidgetSkeleton rows={3} />
        </div>
      </div>
    );
  }
  if (!container) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <div className="flex flex-1 flex-col items-center justify-center gap-1 p-2 text-center">
          <span className="inline-block h-3 w-3 rounded-full bg-error" aria-hidden />
          <span className="text-sm">{target.name || target.id}</span>
          <span className="text-base-content/60 text-xs">{error ?? t("container.notFound")}</span>
        </div>
      </div>
    );
  }

  const running = container.state === "running";

  return (
    <div className="flex h-full flex-col gap-2 p-2">
      {caption}
      <div className="flex items-start gap-2">
        {target.url ? (
          <a
            href={target.url}
            target="_blank"
            rel="noopener noreferrer"
            className="widget-no-drag flex min-w-0 flex-1 items-start gap-2 rounded-field hover:bg-base-200"
          >
            <ContainerIcon item={target} className="size-9 shrink-0" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium text-sm">{target.name || container.name}</span>
              {target.description && (
                <span className="line-clamp-2 text-base-content/60 text-xs">
                  {target.description}
                </span>
              )}
            </span>
          </a>
        ) : (
          <span className="flex min-w-0 flex-1 items-start gap-2">
            <ContainerIcon item={target} className="size-9 shrink-0" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium text-sm">{target.name || container.name}</span>
              {target.description && (
                <span className="line-clamp-2 text-base-content/60 text-xs">
                  {target.description}
                </span>
              )}
            </span>
          </span>
        )}
        <div ref={menuRef} className="widget-no-drag relative shrink-0">
          <Tooltip label={stateText(container.state)}>
            <button
              type="button"
              className="flex size-5 items-center justify-center"
              disabled={pending}
              onClick={toggleMenu}
            >
              <span
                className={`inline-block h-3 w-3 rounded-full ${stateColor(container.state)}`}
              />
            </button>
          </Tooltip>
          {menuOpen && (
            <div className="absolute top-full right-0 z-10 mt-1">
              <ContainerActionsMenu
                pending={pending}
                onAction={(action) => void runAction(action, container)}
                onLogs={() => {
                  closeMenu();
                  openLogsFor(container);
                }}
              />
            </div>
          )}
        </div>
      </div>

      {resources === "charts" ? (
        <div className="mt-auto grid grid-cols-2 gap-2">
          <Sparkline
            points={history.map((point) => point.cpuPercent)}
            label={t("container.cpu")}
            value={running && stats ? `${stats.cpuPercent.toFixed(1)}%` : "—"}
          />
          <Sparkline
            points={history.map((point) => point.memPercent)}
            label={t("container.memory")}
            value={running && stats ? formatBytes(stats.memUsed, locale) : "—"}
            sub={running && stats ? `/ ${formatBytes(stats.memLimit, locale)}` : undefined}
          />
        </div>
      ) : (
        <div className="mt-auto grid grid-cols-2 gap-2">
          <StatCard
            label={t("container.cpu")}
            value={running && stats ? `${stats.cpuPercent.toFixed(1)}%` : "—"}
          />
          <StatCard
            label={t("container.memory")}
            value={running && stats ? formatBytes(stats.memUsed, locale) : "—"}
            sub={running && stats ? `/ ${formatBytes(stats.memLimit, locale)}` : undefined}
          />
        </div>
      )}

      {updates[target.id]?.available && (
        <button
          type="button"
          aria-label={t("container.copyPull")}
          className="flex w-full items-center gap-1 rounded-field bg-warning/15 px-2 py-1 text-left text-warning text-xs hover:bg-warning/25"
          onClick={async () => {
            const ref = updates[target.id]?.image || container.image;
            if (await copyText(pullCommand(ref))) {
              setCopiedBanner(true);
              window.setTimeout(() => setCopiedBanner(false), 2000);
            }
          }}
        >
          {copiedBanner ? (
            <>
              <Check className="size-3.5 shrink-0" />
              {t("container.copied")}
            </>
          ) : (
            <>
              <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-warning" aria-hidden />
              {t("container.updateAvailable")}
            </>
          )}
        </button>
      )}

      {logsModal}
    </div>
  );
}
