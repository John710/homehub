"use client";

import { useCallback, useEffect, useState } from "react";

interface ContainerItem {
  id: string;
  name?: string;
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

function readItems(config: Record<string, unknown>): ContainerItem[] {
  return Array.isArray(config.items) ? (config.items as ContainerItem[]) : [];
}

/** Цвет индикатора состояния. */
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

/** Человекочитаемый объём. */
function formatBytes(bytes: number): string {
  if (!bytes || bytes < 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function portText(ports: ContainerPort[]): string {
  return ports
    .slice(0, 4)
    .map((p) => (p.publicPort ? `${p.publicPort}→${p.privatePort}` : `${p.privatePort}`))
    .join(", ");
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

/** Виджет «Контейнеры»: один контейнер карточкой либо несколько иконками. */
export function ContainerWidget({ config }: { config: Record<string, unknown> }) {
  const connectionId =
    typeof config.connectionId === "string" && config.connectionId ? config.connectionId : "";
  const mode = config.mode === "grid" ? "grid" : "single";
  const items = readItems(config);

  const [containers, setContainers] = useState<ContainerInfo[]>([]);
  const [stats, setStats] = useState<StatsInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pending, setPending] = useState(false);

  const target = items[0];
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
      if (mode === "single" && target) {
        const found =
          list.find((c) => c.id === target.id || c.name === target.id || c.name === target.name) ??
          null;
        if (found && found.state === "running") {
          const s = await dockerOp({ connectionId, op: "stats", id: found.id });
          setStats((s.stats as StatsInfo) ?? null);
        } else {
          setStats(null);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "error");
    }
  }, [connectionId, mode, target]);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), 30_000);
    return () => window.clearInterval(id);
  }, [refresh]);

  async function runAction(action: "start" | "stop" | "restart", container: ContainerInfo) {
    setPending(true);
    setMenuOpen(false);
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
        Выберите подключение Docker
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
        Контейнеры не выбраны
      </div>
    );
  }

  if (mode === "grid") {
    return (
      <div className="hh-links grid h-full grid-cols-[repeat(auto-fill,minmax(72px,1fr))] content-start gap-1 p-1">
        {items.map((item) => {
          const container = findContainer(item);
          const state = container?.state ?? "unknown";
          return (
            <a
              key={item.id}
              href={item.url || "#"}
              target={item.url ? "_blank" : undefined}
              rel="noopener noreferrer"
              className="widget-no-drag relative flex flex-col items-center justify-center gap-1 rounded-field p-1 text-center hover:bg-base-200"
            >
              <span className="relative">
                <ContainerIcon item={item} className="size-8" />
                <span
                  className={`absolute -right-0.5 -bottom-0.5 inline-block h-2.5 w-2.5 rounded-full ring-2 ring-base-100 ${stateColor(state)}`}
                  aria-hidden
                />
              </span>
              <span className="line-clamp-2 text-xs">
                {item.name || container?.name || item.id}
              </span>
            </a>
          );
        })}
      </div>
    );
  }

  // Один контейнер: карточка с состоянием, ресурсами и действиями.
  if (!target) {
    return (
      <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
        Контейнер не выбран
      </div>
    );
  }
  const container = findContainer(target);
  if (!container) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-1 p-2 text-center">
        <span className="inline-block h-3 w-3 rounded-full bg-error" aria-hidden />
        <span className="text-sm">{target.name || target.id}</span>
        <span className="text-base-content/60 text-xs">{error ?? "не найден"}</span>
      </div>
    );
  }

  const running = container.state === "running";

  return (
    <div className="flex h-full min-h-0 items-start gap-3 p-2">
      <div className="widget-no-drag relative shrink-0">
        <button
          type="button"
          className="flex size-10 items-center justify-center"
          title="Действия"
          disabled={pending}
          onClick={() => setMenuOpen((v) => !v)}
        >
          <span className={`inline-block h-3 w-3 rounded-full ${stateColor(container.state)}`} />
        </button>
        {menuOpen && (
          <div className="absolute top-full left-0 z-10 mt-1 flex flex-col overflow-hidden rounded-box border border-base-300 bg-base-100 shadow-lg">
            {(["start", "stop", "restart"] as const).map((action) => (
              <button
                key={action}
                type="button"
                className="px-3 py-1.5 text-left text-sm hover:bg-base-200"
                onClick={() => void runAction(action, container)}
              >
                {action === "start"
                  ? "Запустить"
                  : action === "stop"
                    ? "Остановить"
                    : "Перезапустить"}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 items-center gap-2">
          <ContainerIcon item={target} className="size-6" />
          <span className="truncate font-medium text-sm">{target.name || container.name}</span>
        </div>
        <span className="truncate text-base-content/60 text-xs">
          {container.state} · {container.image}
        </span>
        {container.ports.length > 0 && (
          <span className="truncate text-base-content/60 text-xs">{portText(container.ports)}</span>
        )}
        {running && stats && (
          <div className="flex gap-3 text-xs">
            <span title="CPU">ЦП {stats.cpuPercent.toFixed(1)}%</span>
            <span title="RAM">
              ОЗУ {formatBytes(stats.memUsed)} / {formatBytes(stats.memLimit)}
            </span>
          </div>
        )}
        {target.url && (
          <a
            href={target.url}
            target="_blank"
            rel="noopener noreferrer"
            className="widget-no-drag mt-0.5 text-primary text-xs hover:underline"
          >
            Открыть →
          </a>
        )}
      </div>
    </div>
  );
}
