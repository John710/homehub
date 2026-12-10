"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Tooltip } from "@/components/tooltip";
import { useDismissable } from "@/lib/use-dismissable";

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

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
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
      // biome-ignore lint/performance/noImgElement: изображение отдаёт наш собственный роут
      <img src={item.icon} alt="" className={`${className} rounded object-contain`} />
    );
  }
  return (
    <span className={`${className} flex items-center justify-center rounded bg-base-200 text-xs`}>
      {label.slice(0, 1).toUpperCase()}
    </span>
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

/** Спарклайн 0..100% для режима графиков. */
function Sparkline({
  points,
  label,
  value,
  sub,
}: {
  points: number[];
  label: string;
  value: string;
  sub?: string;
}) {
  const width = 100;
  const height = 30;
  const hasData = points.length > 1;
  let linePath = "";
  let areaPath = "";
  if (hasData) {
    // Авто-масштаб строго по данным: максимум истории — верх графика, минимум — низ.
    const min = Math.min(...points);
    const max = Math.max(...points);
    const lo = max === min ? min - (Math.abs(min) || 1) : min;
    const hi = max === min ? max + (Math.abs(max) || 1) : max;
    const toX = (index: number) => (index / (points.length - 1)) * width;
    const toY = (point: number) => height - ((point - lo) / (hi - lo)) * height;
    linePath = points
      .map(
        (point, index) =>
          `${index === 0 ? "M" : "L"}${toX(index).toFixed(1)},${toY(point).toFixed(1)}`,
      )
      .join(" ");
    areaPath = `${linePath} L${width},${height} L0,${height} Z`;
  }
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-box border border-base-300 bg-base-200/50 px-2 py-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-base-content/60 text-[10px] uppercase tracking-wide">{label}</span>
        <span className="font-medium text-xs tabular-nums">{value}</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-6 w-full"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {hasData ? (
          <>
            <path d={areaPath} className="fill-primary/10" stroke="none" />
            <path
              d={linePath}
              className="stroke-primary"
              fill="none"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
          </>
        ) : (
          <line
            x1="0"
            y1={height - 2}
            x2={width}
            y2={height - 2}
            className="stroke-base-content/20"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      {sub && <span className="text-base-content/50 text-[10px]">{sub}</span>}
    </div>
  );
}

/** Виджет «Контейнеры»: один контейнер карточкой либо несколько иконками. */
export function ContainerWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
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
  const [updates, setUpdates] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { open: menuOpen, toggle: toggleMenu, close: closeMenu, ref: menuRef } = useDismissable();
  // Контейнеры, для которых проверка уже запускалась в этой сессии (чтобы не долбить реестр).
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

      // Статистика (режим одного контейнера).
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

      // Сохранённые проверки обновлений.
      const ids = items.map((item) => item.id);
      const updateData = await dockerOp({ connectionId, op: "updates", ids });
      const rows =
        (updateData.updates as Array<{ containerId: string; updateAvailable: boolean }>) ?? [];
      const map: Record<string, boolean> = {};
      const present = new Set<string>();
      for (const row of rows) {
        map[row.containerId] = row.updateAvailable;
        present.add(row.containerId);
      }
      setUpdates((prev) => ({ ...prev, ...map }));

      // Нет результата — запускаем проверку (например, только что добавили виджет).
      for (const id of ids) {
        if (present.has(id) || checkedRef.current.has(id)) continue;
        checkedRef.current.add(id);
        try {
          const r = await dockerOp({ connectionId, op: "update", id });
          const available = (r.update as { updateAvailable?: boolean } | undefined)
            ?.updateAvailable;
          if (typeof available === "boolean") {
            setUpdates((prev) => ({ ...prev, [id]: available }));
          }
        } catch {
          // реестр недоступен — оставим без значка
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "error");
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
      <div className="hh-links grid h-full grid-cols-[repeat(auto-fill,minmax(72px,1fr))] content-start gap-1 p-1">
        {items.map((item) => {
          const container = findContainer(item);
          const state = container?.state ?? "unknown";
          const inner = (
            <>
              <span className="relative">
                <ContainerIcon item={item} className="size-8" />
                <Tooltip
                  label={stateText(state)}
                  className="absolute -right-0.5 -bottom-0.5 inline-flex"
                >
                  <span
                    className={`inline-block h-2.5 w-2.5 rounded-full ring-2 ring-base-100 ${stateColor(
                      state,
                    )}`}
                  />
                </Tooltip>
                {updates[item.id] && (
                  <Tooltip
                    label={t("container.updateAvailable")}
                    className="absolute -top-0.5 -right-0.5 inline-flex"
                  >
                    <span className="inline-block h-2.5 w-2.5 rounded-full bg-warning ring-2 ring-base-100" />
                  </Tooltip>
                )}
              </span>
              <span className="line-clamp-2 text-xs">
                {item.name || container?.name || item.id}
              </span>
            </>
          );
          const tileClass =
            "widget-no-drag relative flex flex-col items-center justify-center gap-1 rounded-field p-1 text-center";
          return item.url ? (
            <a
              key={item.id}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className={`${tileClass} hover:bg-base-200`}
            >
              {inner}
            </a>
          ) : (
            <div key={item.id} className={tileClass}>
              {inner}
            </div>
          );
        })}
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
  if (!container) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-1 p-2 text-center">
        <span className="inline-block h-3 w-3 rounded-full bg-error" aria-hidden />
        <span className="text-sm">{target.name || target.id}</span>
        <span className="text-base-content/60 text-xs">{error ?? t("container.notFound")}</span>
      </div>
    );
  }

  const running = container.state === "running";

  return (
    <div className="flex h-full flex-col gap-2 p-2">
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
            <div className="absolute top-full right-0 z-10 mt-1 flex flex-col overflow-hidden rounded-box border border-base-300 bg-base-100 shadow-lg">
              {(["start", "stop", "restart"] as const).map((action) => (
                <button
                  key={action}
                  type="button"
                  className="px-3 py-1.5 text-left text-sm hover:bg-base-200"
                  onClick={() => void runAction(action, container)}
                >
                  {t(`container.${action}`)}
                </button>
              ))}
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
            value={running && stats ? formatBytes(stats.memUsed) : "—"}
            sub={running && stats ? `/ ${formatBytes(stats.memLimit)}` : undefined}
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
            value={running && stats ? formatBytes(stats.memUsed) : "—"}
            sub={running && stats ? `/ ${formatBytes(stats.memLimit)}` : undefined}
          />
        </div>
      )}

      {updates[target.id] && (
        <div className="flex items-center gap-1 rounded-field bg-warning/15 px-2 py-1 text-warning text-xs">
          <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-warning" aria-hidden />
          {t("container.updateAvailable")}
        </div>
      )}
    </div>
  );
}
