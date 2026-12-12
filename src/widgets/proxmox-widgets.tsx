"use client";

/**
 * HomeHub — the rest of the Proxmox widgets (the cluster overview lives in proxmox.tsx):
 * one node or guest in detail, storages, tasks, backups, cluster info, RRD charts,
 * replication, HA and one node's network. Everything reads through /api/proxmox (the token
 * stays server-side) and polls on its own cadence; the guest card can also act.
 */

import {
  Activity,
  Archive,
  HardDrive,
  HeartPulse,
  Info,
  ListChecks,
  Monitor,
  Network,
  Repeat,
  Server,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { useConfirm } from "@/components/providers/confirm-provider";
import { formatBytes } from "@/lib/format";
import { Sparkline } from "@/widgets/sparkline";
import { WidgetCaption } from "@/widgets/widget-caption";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

type Translator = (key: string, values?: Record<string, string | number>) => string;

function useProxmoxData<T>(url: string | null, pollMs: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!url) return;
    try {
      const res = await fetch(url);
      const json = (await res.json()) as T & { message?: string };
      if (!res.ok) throw new Error(json.message ?? "error");
      setData(json);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [url]);
  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), pollMs);
    return () => window.clearInterval(id);
  }, [load, pollMs]);
  return { data, error, load };
}

function Frame({
  icon,
  title,
  showTitle,
  onRefresh,
  state,
  errorText,
  emptyText,
  children,
}: {
  icon: ReactNode;
  title: string;
  showTitle: boolean;
  onRefresh: () => Promise<void> | void;
  state: "no-connection" | "loading" | "error" | "empty" | "ready";
  errorText?: string | null;
  emptyText?: string;
  children?: ReactNode;
}) {
  const t = useTranslations();
  const caption = (
    <WidgetCaption icon={icon} title={title} showTitle={showTitle} onRefresh={onRefresh} />
  );
  if (state === "no-connection") {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {t("proxmox.noConnection")}
        </p>
      </div>
    );
  }
  if (state === "error") {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {errorText}
        </p>
      </div>
    );
  }
  if (state === "loading") {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <WidgetSkeleton rows={4} />
      </div>
    );
  }
  if (state === "empty") {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {emptyText}
        </p>
      </div>
    );
  }
  return (
    <div className="flex h-full min-h-0 flex-col gap-1">
      {caption}
      {children}
    </div>
  );
}

function configOf(config: Record<string, unknown>) {
  return {
    connectionId: typeof config.connectionId === "string" ? config.connectionId : "",
    title: typeof config.title === "string" ? config.title : "",
    showTitle: config.showTitle !== false,
    node: typeof config.node === "string" ? config.node : "",
    vmid: typeof config.vmid === "string" ? config.vmid : "",
    guestKind: config.guestKind === "lxc" ? ("lxc" as const) : ("vm" as const),
    targetKind:
      config.targetKind === "vm" || config.targetKind === "lxc" ? config.targetKind : "node",
    timeframe:
      config.timeframe === "week" || config.timeframe === "month" ? config.timeframe : "day",
  };
}

function apiUrl(connectionId: string, params: Record<string, string>): string {
  const query = new URLSearchParams({ connectionId, ...params });
  return `/api/proxmox?${query.toString()}`;
}

function barClass(percent: number): string {
  return percent >= 90 ? "bg-error" : percent >= 70 ? "bg-warning" : "bg-success";
}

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
            className={`block h-full ${barClass(percent)}`}
            style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
          />
        </span>
      )}
    </div>
  );
}

function formatUptime(seconds: number, t: Translator): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return t("system.uptimeDaysHours", { days, hours });
  if (hours > 0) return t("system.uptimeHours", { hours, minutes });
  return t("system.uptimeMinutes", { minutes });
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}:${String(s).padStart(2, "0")}` : `${s}s`;
}

// ── Node ──────────────────────────────────────────────────────────────────────────────────────

interface NodeStatusData {
  status: {
    cpuPercent: number | null;
    memUsed: number | null;
    memTotal: number | null;
    swapUsed: number | null;
    swapTotal: number | null;
    load1: number | null;
    load5: number | null;
    load15: number | null;
    uptime: number | null;
    rootUsed: number | null;
    rootTotal: number | null;
  } | null;
  message?: string;
}

export function ProxmoxNodeWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const cfg = configOf(config);
  const title = cfg.title || t("widgetType.proxmox-node");
  const url =
    cfg.connectionId && cfg.node
      ? apiUrl(cfg.connectionId, { kind: "node", node: cfg.node })
      : null;
  const { data, error, load } = useProxmoxData<NodeStatusData>(url, 30_000);
  const status = data?.status ?? null;
  const state = !cfg.connectionId
    ? "no-connection"
    : !cfg.node
      ? "empty"
      : error && !status
        ? "error"
        : !status
          ? "loading"
          : "ready";
  const pct = (used: number | null, total: number | null) =>
    used !== null && total !== null && total > 0 ? (used / total) * 100 : null;

  const cards: Array<{
    label: string;
    value: string;
    sub?: string;
    percent: number | null;
  }> = status
    ? [
        {
          label: "CPU",
          value: status.cpuPercent !== null ? `${Math.round(status.cpuPercent)}%` : "—",
          sub:
            status.load1 !== null
              ? `load ${status.load1.toFixed(2)} · ${status.load5?.toFixed(2) ?? "—"} · ${status.load15?.toFixed(2) ?? "—"}`
              : undefined,
          percent: status.cpuPercent,
        },
        {
          label: t("xui.memory"),
          value: status.memUsed !== null ? formatBytes(status.memUsed, locale) : "—",
          sub: status.memTotal !== null ? `/ ${formatBytes(status.memTotal, locale)}` : undefined,
          percent: pct(status.memUsed, status.memTotal),
        },
        {
          label: t("proxmox.swap"),
          value: status.swapUsed !== null ? formatBytes(status.swapUsed, locale) : "—",
          sub:
            status.swapTotal !== null && status.swapTotal > 0
              ? `/ ${formatBytes(status.swapTotal, locale)}`
              : undefined,
          percent: pct(status.swapUsed, status.swapTotal),
        },
        {
          label: t("proxmox.rootDisk"),
          value: status.rootUsed !== null ? formatBytes(status.rootUsed, locale) : "—",
          sub: status.rootTotal !== null ? `/ ${formatBytes(status.rootTotal, locale)}` : undefined,
          percent: pct(status.rootUsed, status.rootTotal),
        },
      ]
    : [];

  return (
    <Frame
      icon={<Server className="size-4" />}
      title={title}
      showTitle={cfg.showTitle}
      onRefresh={load}
      state={state}
      errorText={error}
      emptyText={t("proxmox.pickNode")}
    >
      {status && (
        <div className="min-h-0 flex-1 overflow-auto">
          <p className="px-1 pb-1 text-xs text-base-content/60">
            {cfg.node}
            {status.uptime !== null && ` · ${formatUptime(status.uptime, t)}`}
          </p>
          <div className="grid grid-cols-2 gap-1.5 px-0.5">
            {cards.map((card) => (
              <StatCard key={card.label} {...card} />
            ))}
          </div>
        </div>
      )}
    </Frame>
  );
}

// ── Guest ─────────────────────────────────────────────────────────────────────────────────────

interface GuestStatusData {
  status: {
    name?: string;
    status: string;
    cpuPercent: number | null;
    mem: number | null;
    maxmem: number | null;
    disk: number | null;
    maxdisk: number | null;
    uptime: number | null;
  } | null;
  snapshots: Array<{ name: string; snaptime: number | null; description: string }>;
  message?: string;
}

type GuestActionName = "start" | "stop" | "shutdown" | "reboot";

export function ProxmoxGuestWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const confirm = useConfirm();
  const cfg = configOf(config);
  const title = cfg.title || t("widgetType.proxmox-guest");
  const url =
    cfg.connectionId && cfg.node && cfg.vmid
      ? apiUrl(cfg.connectionId, {
          kind: "guest",
          node: cfg.node,
          vmid: cfg.vmid,
          guestKind: cfg.guestKind,
        })
      : null;
  const { data, error, load } = useProxmoxData<GuestStatusData>(url, 15_000);
  const [busy, setBusy] = useState(false);
  const status = data?.status ?? null;
  const running = status?.status === "running";
  const state = !cfg.connectionId
    ? "no-connection"
    : !cfg.node || !cfg.vmid
      ? "empty"
      : error && !status
        ? "error"
        : !status
          ? "loading"
          : "ready";

  async function act(action: GuestActionName) {
    if (busy) return;
    const ok = await confirm({
      title: t("proxmox.actTitle", {
        action: t(`proxmox.act_${action}`),
        name: status?.name || cfg.vmid,
      }),
      description: t("proxmox.actConfirm"),
      confirmLabel: t(`proxmox.act_${action}`),
      danger: action === "stop" || action === "shutdown",
    });
    if (!ok) return;
    setBusy(true);
    try {
      const res = await fetch("/api/proxmox", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          connectionId: cfg.connectionId,
          node: cfg.node,
          vmid: cfg.vmid,
          guestKind: cfg.guestKind,
          action,
        }),
      });
      if (!res.ok) throw new Error("action failed");
      await load();
    } catch {
      // The next poll shows the real state.
    } finally {
      setBusy(false);
    }
  }

  const pct = (used: number | null, total: number | null) =>
    used !== null && total !== null && total > 0 ? (used / total) * 100 : null;
  const bars: Array<{ label: string; percent: number | null }> = status
    ? [
        { label: "CPU", percent: status.cpuPercent },
        { label: t("xui.memory"), percent: pct(status.mem, status.maxmem) },
        { label: t("proxmox.disk"), percent: pct(status.disk, status.maxdisk) },
      ]
    : [];

  return (
    <Frame
      icon={<Monitor className="size-4" />}
      title={title}
      showTitle={cfg.showTitle}
      onRefresh={load}
      state={state}
      errorText={error}
      emptyText={t("proxmox.pickGuest")}
    >
      {status && (
        <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-auto">
          <p className="flex items-center gap-2 px-1 text-xs">
            <span
              className={`size-2 shrink-0 rounded-full ${running ? "bg-success" : "bg-error"}`}
              aria-hidden
            />
            <span className="font-medium text-sm">{status.status || "—"}</span>
            <span className="text-base-content/60">
              {cfg.node} · {cfg.guestKind === "lxc" ? "CT" : "VM"} {cfg.vmid}
              {status.name ? ` · ${status.name}` : ""}
              {status.uptime !== null && running ? ` · ${formatUptime(status.uptime, t)}` : ""}
            </span>
          </p>
          <div className="grid grid-cols-3 gap-1.5 px-0.5">
            {bars.map((bar) => (
              <StatCard
                key={bar.label}
                label={bar.label}
                value={bar.percent !== null ? `${Math.round(bar.percent)}%` : "—"}
                percent={bar.percent}
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5 px-1">
            {!running && (
              <button
                type="button"
                className="btn btn-success btn-sm"
                disabled={busy}
                onClick={() => void act("start")}
              >
                {t("proxmox.act_start")}
              </button>
            )}
            {running && (
              <>
                <button
                  type="button"
                  className="btn btn-sm border border-base-300 bg-base-200/70"
                  disabled={busy}
                  onClick={() => void act("reboot")}
                >
                  {t("proxmox.act_reboot")}
                </button>
                <button
                  type="button"
                  className="btn btn-sm border border-base-300 bg-base-200/70"
                  disabled={busy}
                  onClick={() => void act("shutdown")}
                >
                  {t("proxmox.act_shutdown")}
                </button>
                <button
                  type="button"
                  className="btn btn-sm border border-error/40 bg-error/10 text-error"
                  disabled={busy}
                  onClick={() => void act("stop")}
                >
                  {t("proxmox.act_stop")}
                </button>
              </>
            )}
          </div>
          {data && data.snapshots.length > 0 && (
            <div className="px-1">
              <p className="font-medium text-base-content/60 text-[11px] uppercase tracking-wide">
                {t("proxmox.snapshots")}
              </p>
              <ul>
                {data.snapshots.map((snap) => (
                  <li
                    key={snap.name}
                    className="flex items-center gap-2 rounded-field px-1 py-0.5 text-xs"
                  >
                    <span className="min-w-0 flex-1 truncate">{snap.name}</span>
                    {snap.snaptime !== null && (
                      <span className="shrink-0 text-base-content/50 tabular-nums">
                        {new Date(snap.snaptime * 1000).toLocaleString(locale, {
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Frame>
  );
}

// ── Storage ───────────────────────────────────────────────────────────────────────────────────

interface ResourcesData {
  resources: Array<{
    kind: string;
    id: string;
    name: string;
    node: string;
    status: string;
    storage: string;
    content: string;
    disk: number | null;
    maxdisk: number | null;
  }>;
  message?: string;
}

export function ProxmoxStorageWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const cfg = configOf(config);
  const title = cfg.title || t("widgetType.proxmox-storage");
  const url = cfg.connectionId ? apiUrl(cfg.connectionId, {}) : null;
  const { data, error, load } = useProxmoxData<ResourcesData>(url, 30_000);
  const storages = (data?.resources ?? []).filter((r) => r.kind === "storage");
  const state = !cfg.connectionId
    ? "no-connection"
    : error && !data
      ? "error"
      : !data
        ? "loading"
        : storages.length === 0
          ? "empty"
          : "ready";

  return (
    <Frame
      icon={<HardDrive className="size-4" />}
      title={title}
      showTitle={cfg.showTitle}
      onRefresh={load}
      state={state}
      errorText={error}
      emptyText={t("proxmox.storageEmpty")}
    >
      <ul className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-auto pr-0.5">
        {storages.map((s) => {
          const percent =
            s.disk !== null && s.maxdisk !== null && s.maxdisk > 0
              ? (s.disk / s.maxdisk) * 100
              : null;
          return (
            <li
              key={s.id || s.name}
              className="rounded-box border border-base-300 bg-base-200/50 px-2 py-1.5"
            >
              <div className="flex items-center gap-2">
                <span
                  className={`size-2 shrink-0 rounded-full ${s.status === "available" || s.status === "active" ? "bg-success" : "bg-error"}`}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {s.name}
                  <span className="font-normal text-base-content/45"> · {s.node}</span>
                </span>
                {percent !== null && (
                  <span className="shrink-0 font-medium text-sm tabular-nums">
                    {Math.round(percent)}%
                  </span>
                )}
              </div>
              {percent !== null && (
                <span className="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-base-300">
                  <span
                    className={`block h-full ${barClass(percent)}`}
                    style={{ width: `${Math.min(100, percent)}%` }}
                  />
                </span>
              )}
              <p className="truncate pt-0.5 text-[10px] text-base-content/45">
                {[
                  s.content,
                  s.disk !== null && s.maxdisk !== null
                    ? `${formatBytes(s.disk, locale)} / ${formatBytes(s.maxdisk, locale)}`
                    : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </li>
          );
        })}
      </ul>
    </Frame>
  );
}

// ── Tasks ─────────────────────────────────────────────────────────────────────────────────────

interface TaskRow {
  upid: string;
  node: string;
  type: string;
  guestId: string;
  user: string;
  starttime: number | null;
  endtime: number | null;
  status: string;
  exitstatus: string;
}

function taskState(task: TaskRow): "running" | "ok" | "error" {
  if (task.status === "running") return "running";
  return task.exitstatus === "OK" || task.exitstatus === "" ? "ok" : "error";
}

function TaskRowView({ task }: { task: TaskRow }) {
  const t = useTranslations();
  const locale = useLocale();
  const state = taskState(task);
  const duration =
    task.starttime !== null
      ? Math.max(0, (task.endtime ?? Date.now() / 1000) - task.starttime)
      : null;
  return (
    <li className="flex items-center gap-2 rounded-field px-1 py-1 hover:bg-base-200/60">
      <span
        className={`size-2 shrink-0 rounded-full ${state === "running" ? "animate-pulse bg-warning" : state === "ok" ? "bg-success" : "bg-error"}`}
        aria-hidden
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm">
          {task.type}
          {task.guestId ? ` ${task.guestId}` : ""}
        </span>
        <span className="truncate text-[10px] text-base-content/45">
          {task.node}
          {task.user ? ` · ${task.user}` : ""}
          {task.starttime !== null &&
            ` · ${new Date(task.starttime * 1000).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}`}
          {state === "error" && task.exitstatus ? ` · ${task.exitstatus}` : ""}
        </span>
      </span>
      <span className="shrink-0 text-[11px] text-base-content/60 tabular-nums">
        {state === "running"
          ? t("proxmox.taskRunning")
          : duration !== null
            ? formatDuration(duration)
            : "—"}
      </span>
    </li>
  );
}

export function ProxmoxTasksWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const cfg = configOf(config);
  const url = cfg.connectionId ? apiUrl(cfg.connectionId, { kind: "tasks" }) : null;
  const { data, error, load } = useProxmoxData<{ tasks: TaskRow[] }>(url, 15_000);
  const tasks = data?.tasks ?? [];
  const state = !cfg.connectionId
    ? "no-connection"
    : error && !data
      ? "error"
      : !data
        ? "loading"
        : tasks.length === 0
          ? "empty"
          : "ready";
  return (
    <Frame
      icon={<ListChecks className="size-4" />}
      title={cfg.title || t("widgetType.proxmox-tasks")}
      showTitle={cfg.showTitle}
      onRefresh={load}
      state={state}
      errorText={error}
      emptyText={t("proxmox.tasksEmpty")}
    >
      <ul className="min-h-0 flex-1 overflow-auto pr-0.5">
        {tasks.map((task) => (
          <TaskRowView key={task.upid || `${task.type}-${task.starttime}`} task={task} />
        ))}
      </ul>
    </Frame>
  );
}

// ── Backups ───────────────────────────────────────────────────────────────────────────────────

export function ProxmoxBackupsWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const cfg = configOf(config);
  const url = cfg.connectionId ? apiUrl(cfg.connectionId, { kind: "backups" }) : null;
  const { data, error, load } = useProxmoxData<{
    jobs: Array<{
      id: string;
      storage: string;
      schedule: string;
      mode: string;
      vmid: string;
      enabled: boolean;
      comment: string;
    }>;
    runs: TaskRow[];
  }>(url, 60_000);
  const jobs = data?.jobs ?? [];
  const runs = data?.runs ?? [];
  const state = !cfg.connectionId
    ? "no-connection"
    : error && !data
      ? "error"
      : !data
        ? "loading"
        : jobs.length === 0 && runs.length === 0
          ? "empty"
          : "ready";
  return (
    <Frame
      icon={<Archive className="size-4" />}
      title={cfg.title || t("widgetType.proxmox-backups")}
      showTitle={cfg.showTitle}
      onRefresh={load}
      state={state}
      errorText={error}
      emptyText={t("proxmox.backupsEmpty")}
    >
      <div className="min-h-0 flex-1 overflow-auto pr-0.5">
        <ul>
          {jobs.map((job) => (
            <li
              key={job.id || job.storage}
              className="flex items-center gap-2 rounded-field px-1 py-1 hover:bg-base-200/60"
            >
              <span
                className={`size-2 shrink-0 rounded-full ${job.enabled ? "bg-success" : "bg-base-content/30"}`}
                aria-hidden
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm">
                  {job.storage}
                  {job.vmid ? <span className="text-base-content/45"> · {job.vmid}</span> : null}
                </span>
                <span className="truncate text-[10px] text-base-content/45">
                  {[job.schedule, job.mode, job.comment].filter(Boolean).join(" · ")}
                </span>
              </span>
            </li>
          ))}
        </ul>
        {runs.length > 0 && (
          <>
            <p className="px-1 pt-1.5 font-medium text-[11px] text-base-content/50 uppercase tracking-wide">
              {t("proxmox.recentRuns")}
            </p>
            <ul>
              {runs.slice(0, 8).map((task) => (
                <TaskRowView key={task.upid || task.starttime} task={task} />
              ))}
            </ul>
          </>
        )}
      </div>
    </Frame>
  );
}

// ── Cluster info ──────────────────────────────────────────────────────────────────────────────

export function ProxmoxInfoWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const cfg = configOf(config);
  const url = cfg.connectionId ? apiUrl(cfg.connectionId, { kind: "cluster" }) : null;
  const { data, error, load } = useProxmoxData<{
    info: {
      version: string;
      release: string;
      quorumAvailable: boolean;
      votes: number | null;
      expectedVotes: number | null;
      nodesOnline: number;
      nodesTotal: number;
    } | null;
  }>(url, 60_000);
  const info = data?.info ?? null;
  const state = !cfg.connectionId
    ? "no-connection"
    : error && !info
      ? "error"
      : !info
        ? "loading"
        : "ready";
  return (
    <Frame
      icon={<Info className="size-4" />}
      title={cfg.title || t("widgetType.proxmox-info")}
      showTitle={cfg.showTitle}
      onRefresh={load}
      state={state}
      errorText={error}
    >
      {info && (
        <ul className="flex flex-col gap-1.5 px-1 text-sm">
          <li className="flex items-center gap-2">
            <span className="w-24 shrink-0 text-base-content/60">{t("proxmox.version")}</span>
            <span className="tabular-nums">
              {info.version || "—"}
              {info.release ? ` (${info.release})` : ""}
            </span>
          </li>
          <li className="flex items-center gap-2">
            <span className="w-24 shrink-0 text-base-content/60">{t("proxmox.quorum")}</span>
            <span
              className={`size-2 shrink-0 rounded-full ${info.quorumAvailable ? "bg-success" : "bg-error"}`}
              aria-hidden
            />
            <span className="tabular-nums">
              {info.quorumAvailable ? t("proxmox.quorumOk") : t("proxmox.quorumLost")}
              {info.votes !== null && info.expectedVotes !== null
                ? ` · ${info.votes}/${info.expectedVotes}`
                : ""}
            </span>
          </li>
          <li className="flex items-center gap-2">
            <span className="w-24 shrink-0 text-base-content/60">{t("proxmox.nodes")}</span>
            <span className="tabular-nums">
              {t("proxmox.nodesOnline", { online: info.nodesOnline, total: info.nodesTotal })}
            </span>
          </li>
        </ul>
      )}
    </Frame>
  );
}

// ── RRD charts ────────────────────────────────────────────────────────────────────────────────

export function ProxmoxRrdWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const cfg = configOf(config);
  const title = cfg.title || t("widgetType.proxmox-rrd");
  const ready = cfg.connectionId && cfg.node && (cfg.targetKind === "node" || cfg.vmid);
  const url = ready
    ? apiUrl(cfg.connectionId, {
        kind: "rrd",
        node: cfg.node,
        targetKind: cfg.targetKind,
        vmid: cfg.vmid,
        timeframe: cfg.timeframe,
      })
    : null;
  const { data, error, load } = useProxmoxData<{
    points: Array<{
      cpuPercent: number | null;
      memPercent: number | null;
      netTotal: number | null;
      diskTotal: number | null;
    }>;
  }>(url, 60_000);
  const points = data?.points ?? [];
  const state = !cfg.connectionId
    ? "no-connection"
    : !ready
      ? "empty"
      : error && !data
        ? "error"
        : !data
          ? "loading"
          : points.length === 0
            ? "empty"
            : "ready";
  const series = (key: "cpuPercent" | "memPercent" | "netTotal" | "diskTotal") =>
    points.map((p) => p[key] ?? 0);
  const last = points[points.length - 1];

  return (
    <Frame
      icon={<Activity className="size-4" />}
      title={title}
      showTitle={cfg.showTitle}
      onRefresh={load}
      state={state}
      errorText={error}
      emptyText={cfg.connectionId && ready ? t("proxmox.rrdEmpty") : t("proxmox.pickNode")}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-auto pr-0.5">
        <Sparkline
          label={t("proxmox.rrdCpu")}
          value={last?.cpuPercent != null ? `${Math.round(last.cpuPercent)}%` : "—"}
          points={series("cpuPercent")}
          svgClassName="block h-3 w-full"
        />
        <Sparkline
          label={t("proxmox.rrdMem")}
          value={last?.memPercent != null ? `${Math.round(last.memPercent)}%` : "—"}
          points={series("memPercent")}
          svgClassName="block h-3 w-full"
        />
        <Sparkline
          label={t("proxmox.rrdNet")}
          value={last?.netTotal != null ? `${formatBytes(last.netTotal, locale)}/s` : "—"}
          points={series("netTotal")}
          svgClassName="block h-3 w-full"
        />
        <Sparkline
          label={t("proxmox.rrdDisk")}
          value={
            last?.diskTotal != null
              ? cfg.targetKind === "node"
                ? formatBytes(last.diskTotal, locale)
                : `${formatBytes(last.diskTotal, locale)}/s`
              : "—"
          }
          points={series("diskTotal")}
          svgClassName="block h-3 w-full"
        />
      </div>
    </Frame>
  );
}

// ── Replication ───────────────────────────────────────────────────────────────────────────────

export function ProxmoxReplicationWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const cfg = configOf(config);
  const url = cfg.connectionId ? apiUrl(cfg.connectionId, { kind: "replication" }) : null;
  const { data, error, load } = useProxmoxData<{
    jobs: Array<{
      id: string;
      type: string;
      source: string;
      target: string;
      schedule: string;
      enabled: boolean;
      lastSync: number | null;
      lastExitStatus: string;
    }>;
  }>(url, 60_000);
  const jobs = data?.jobs ?? [];
  const state = !cfg.connectionId
    ? "no-connection"
    : error && !data
      ? "error"
      : !data
        ? "loading"
        : jobs.length === 0
          ? "empty"
          : "ready";
  return (
    <Frame
      icon={<Repeat className="size-4" />}
      title={cfg.title || t("widgetType.proxmox-replication")}
      showTitle={cfg.showTitle}
      onRefresh={load}
      state={state}
      errorText={error}
      emptyText={t("proxmox.replicationEmpty")}
    >
      <ul className="min-h-0 flex-1 overflow-auto pr-0.5">
        {jobs.map((job) => (
          <li
            key={job.id}
            className="flex items-center gap-2 rounded-field px-1 py-1 hover:bg-base-200/60"
          >
            <span
              className={`size-2 shrink-0 rounded-full ${job.enabled ? "bg-success" : "bg-base-content/30"}`}
              aria-hidden
            />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm">
                {job.source} → {job.target}
              </span>
              <span className="truncate text-[10px] text-base-content/45">
                {[job.type, job.schedule].filter(Boolean).join(" · ")}
                {job.lastSync !== null &&
                  ` · ${t("proxmox.lastSync")} ${new Date(job.lastSync * 1000).toLocaleString(locale, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`}
              </span>
            </span>
            {job.lastExitStatus && (
              <span
                className={`shrink-0 text-[11px] ${job.lastExitStatus === "OK" ? "text-success" : "text-error"}`}
              >
                {job.lastExitStatus}
              </span>
            )}
          </li>
        ))}
      </ul>
    </Frame>
  );
}

// ── HA ────────────────────────────────────────────────────────────────────────────────────────

export function ProxmoxHaWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const cfg = configOf(config);
  const url = cfg.connectionId ? apiUrl(cfg.connectionId, { kind: "ha" }) : null;
  const { data, error, load } = useProxmoxData<{
    resources: Array<{ sid: string; state: string; node: string; type: string }>;
    groups: string[];
  }>(url, 30_000);
  const resources = data?.resources ?? [];
  const state = !cfg.connectionId
    ? "no-connection"
    : error && !data
      ? "error"
      : !data
        ? "loading"
        : resources.length === 0
          ? "empty"
          : "ready";
  const stateClass = (s: string) =>
    s === "started"
      ? "bg-success/15 text-success"
      : s === "stopped" || s === "error"
        ? "bg-error/15 text-error"
        : "bg-warning/15 text-warning";
  return (
    <Frame
      icon={<HeartPulse className="size-4" />}
      title={cfg.title || t("widgetType.proxmox-ha")}
      showTitle={cfg.showTitle}
      onRefresh={load}
      state={state}
      errorText={error}
      emptyText={t("proxmox.haEmpty")}
    >
      <div className="min-h-0 flex-1 overflow-auto pr-0.5">
        <ul>
          {resources.map((r) => (
            <li
              key={r.sid}
              className="flex items-center gap-2 rounded-field px-1 py-1 hover:bg-base-200/60"
            >
              <span className="min-w-0 flex-1 truncate text-sm">
                {r.sid}
                <span className="text-base-content/45"> · {r.node}</span>
              </span>
              <span
                className={`shrink-0 rounded-full px-1.5 py-0.5 font-medium text-[10px] ${stateClass(r.state)}`}
              >
                {r.state || "—"}
              </span>
            </li>
          ))}
        </ul>
        {data && data.groups.length > 0 && (
          <p className="truncate px-1 pt-1 text-[11px] text-base-content/50">
            {t("proxmox.haGroups")}: {data.groups.join(", ")}
          </p>
        )}
      </div>
    </Frame>
  );
}

// ── Node network ──────────────────────────────────────────────────────────────────────────────

export function ProxmoxNetworkWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const cfg = configOf(config);
  const url =
    cfg.connectionId && cfg.node
      ? apiUrl(cfg.connectionId, { kind: "network", node: cfg.node })
      : null;
  const { data, error, load } = useProxmoxData<{
    interfaces: Array<{
      iface: string;
      type: string;
      active: boolean;
      address: string;
      gateway: string;
      bridgePorts: string;
    }>;
  }>(url, 60_000);
  const interfaces = data?.interfaces ?? [];
  const state = !cfg.connectionId
    ? "no-connection"
    : !cfg.node
      ? "empty"
      : error && !data
        ? "error"
        : !data
          ? "loading"
          : interfaces.length === 0
            ? "empty"
            : "ready";
  return (
    <Frame
      icon={<Network className="size-4" />}
      title={cfg.title || t("widgetType.proxmox-network")}
      showTitle={cfg.showTitle}
      onRefresh={load}
      state={state}
      errorText={error}
      emptyText={t("proxmox.pickNode")}
    >
      <ul className="min-h-0 flex-1 overflow-auto pr-0.5">
        {interfaces.map((iface) => (
          <li
            key={iface.iface}
            className="flex items-center gap-2 rounded-field px-1 py-1 hover:bg-base-200/60"
          >
            <span
              className={`size-2 shrink-0 rounded-full ${iface.active ? "bg-success" : "bg-base-content/30"}`}
              aria-hidden
            />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-mono text-sm">{iface.iface}</span>
              <span className="truncate text-[10px] text-base-content/45">
                {[
                  iface.type,
                  iface.bridgePorts ? `→ ${iface.bridgePorts}` : "",
                  iface.gateway ? `gw ${iface.gateway}` : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            {iface.address && (
              <span className="shrink-0 font-mono text-xs tabular-nums">{iface.address}</span>
            )}
          </li>
        ))}
      </ul>
    </Frame>
  );
}
