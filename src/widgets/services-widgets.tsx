"use client";

/**
 * HomeHub — the Traefik, CrowdSec, Databasus and Zerobyte widgets.
 *
 * Each reads its service through our own /api/<service> route on a poll and renders the
 * same small language as the rest of the panel: metric cards on top, honest lists below.
 */

import { Archive, Database, Globe, ShieldAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { WidgetCaption } from "@/widgets/widget-caption";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

function useServiceData<T>(url: string | null, pollMs: number) {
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

function configOf(config: Record<string, unknown>) {
  return {
    connectionId: typeof config.connectionId === "string" ? config.connectionId : "",
    title: typeof config.title === "string" ? config.title : "",
    showTitle: config.showTitle !== false,
  };
}

function Frame({
  icon,
  title,
  showTitle,
  onRefresh,
  ready,
  error,
  hasData,
  noConnectionText,
  emptyText,
  children,
}: {
  icon: ReactNode;
  title: string;
  showTitle: boolean;
  onRefresh: () => Promise<void> | void;
  ready: boolean;
  error: string | null;
  hasData: boolean;
  noConnectionText: string;
  emptyText?: string;
  children?: ReactNode;
}) {
  const caption = (
    <WidgetCaption icon={icon} title={title} showTitle={showTitle} onRefresh={onRefresh} />
  );
  if (!ready) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {noConnectionText}
        </p>
      </div>
    );
  }
  if (error && !hasData) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {error}
        </p>
      </div>
    );
  }
  if (!hasData) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <WidgetSkeleton rows={4} />
      </div>
    );
  }
  return (
    <div className="flex h-full min-h-0 flex-col gap-1">
      {caption}
      {emptyText ? (
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {emptyText}
        </p>
      ) : (
        children
      )}
    </div>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex min-w-0 flex-col rounded-box border border-base-300 bg-base-200/50 px-2 py-1.5">
      <span className="truncate text-[10px] text-base-content/60 uppercase tracking-wide">
        {label}
      </span>
      <span className="truncate font-medium text-sm tabular-nums">{value}</span>
      {sub && <span className="truncate text-[10px] text-base-content/50 tabular-nums">{sub}</span>}
    </div>
  );
}

// ── Traefik ───────────────────────────────────────────────────────────────────────────────────

interface TraefikData {
  version: string;
  routers: Array<{
    name: string;
    status: string;
    entryPoints: string[];
    service: string;
    tls: boolean;
    error: string;
  }>;
  services: Array<{ name: string; status: string; serversUp: number; serversTotal: number }>;
}

export function TraefikWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const cfg = configOf(config);
  const url = cfg.connectionId
    ? `/api/traefik?connectionId=${encodeURIComponent(cfg.connectionId)}`
    : null;
  const { data, error, load } = useServiceData<TraefikData>(url, 30_000);
  const routers = data?.routers ?? [];
  const enabled = routers.filter((r) => r.status === "enabled").length;
  const servicesUp = (data?.services ?? []).reduce((sum, s) => sum + s.serversUp, 0);
  const servicesTotal = (data?.services ?? []).reduce((sum, s) => sum + s.serversTotal, 0);

  return (
    <Frame
      icon={<Globe className="size-4" />}
      title={cfg.title || t("widgetType.traefik")}
      showTitle={cfg.showTitle}
      onRefresh={load}
      ready={Boolean(cfg.connectionId)}
      error={error}
      hasData={data !== null}
      noConnectionText={t("traefik.noConnection")}
      emptyText={data && routers.length === 0 ? t("traefik.empty") : undefined}
    >
      <div className="grid grid-cols-3 gap-1.5">
        <StatCard
          label={t("traefik.routers")}
          value={`${enabled}/${routers.length}`}
          sub={data?.version ? `v${data.version}` : undefined}
        />
        <StatCard
          label={t("traefik.services")}
          value={`${servicesUp}/${servicesTotal}`}
          sub={t("traefik.serversUp")}
        />
        <StatCard
          label={t("traefik.routersError")}
          value={String(routers.filter((r) => r.status === "error" || r.error).length)}
        />
      </div>
      <ul className="min-h-0 flex-1 overflow-auto pr-0.5">
        {routers.map((router) => (
          <li
            key={router.name}
            className="flex items-center gap-2 rounded-field px-1 py-1 hover:bg-base-200/60"
          >
            <span
              className={`size-2 shrink-0 rounded-full ${router.error || router.status === "error" ? "bg-error" : router.status === "enabled" ? "bg-success" : "bg-base-content/30"}`}
              aria-hidden
            />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-mono text-sm">{router.name}</span>
              <span className="truncate text-[10px] text-base-content/45">
                {[router.entryPoints.join(", "), router.service].filter(Boolean).join(" · ")}
              </span>
            </span>
            {router.tls && (
              <span className="shrink-0 rounded bg-info/15 px-1.5 py-0.5 font-medium text-[9px] text-info uppercase tracking-wide">
                TLS
              </span>
            )}
          </li>
        ))}
      </ul>
    </Frame>
  );
}

// ── CrowdSec ──────────────────────────────────────────────────────────────────────────────────

interface CrowdsecData {
  decisions: Array<{
    value: string;
    scope: string;
    type: string;
    origin: string;
    scenario: string;
    duration: string;
  }>;
}

export function CrowdsecWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const cfg = configOf(config);
  const url = cfg.connectionId
    ? `/api/crowdsec?connectionId=${encodeURIComponent(cfg.connectionId)}`
    : null;
  const { data, error, load } = useServiceData<CrowdsecData>(url, 30_000);
  const decisions = data?.decisions ?? [];
  const bans = decisions.filter((d) => d.type === "ban").length;

  return (
    <Frame
      icon={<ShieldAlert className="size-4" />}
      title={cfg.title || t("widgetType.crowdsec")}
      showTitle={cfg.showTitle}
      onRefresh={load}
      ready={Boolean(cfg.connectionId)}
      error={error}
      hasData={data !== null}
      noConnectionText={t("crowdsec.noConnection")}
      emptyText={data && decisions.length === 0 ? t("crowdsec.empty") : undefined}
    >
      <div className="grid grid-cols-3 gap-1.5">
        <StatCard label={t("crowdsec.decisions")} value={String(decisions.length)} />
        <StatCard label={t("crowdsec.bans")} value={String(bans)} />
        <StatCard label={t("crowdsec.other")} value={String(decisions.length - bans)} />
      </div>
      <ul className="min-h-0 flex-1 overflow-auto pr-0.5">
        {decisions.slice(0, 30).map((d) => (
          <li
            key={`${d.value}-${d.type}-${d.scope}-${d.origin}-${d.scenario}-${d.duration}`}
            className="flex items-center gap-2 rounded-field px-1 py-1 hover:bg-base-200/60"
          >
            <span className="min-w-0 flex-1 truncate font-mono text-sm">{d.value}</span>
            <span
              className={`shrink-0 rounded-full px-1.5 py-0.5 font-medium text-[10px] ${d.type === "ban" ? "bg-error/15 text-error" : "bg-warning/15 text-warning"}`}
            >
              {d.type || "—"}
            </span>
            <span className="shrink-0 text-[10px] text-base-content/45">
              {[d.scope, d.origin, d.duration].filter(Boolean).join(" · ")}
            </span>
          </li>
        ))}
      </ul>
    </Frame>
  );
}

// ── Databasus ─────────────────────────────────────────────────────────────────────────────────

interface DatabasusData {
  databases: Array<{ id: string; name: string }>;
  backups: Array<{
    id: string;
    databaseId: string;
    status: string;
    sizeMb: number | null;
    durationMs: number | null;
    verificationStatus: string;
    createdAt: string;
    failMessage: string;
  }>;
}

export function DatabasusWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const cfg = configOf(config);
  const url = cfg.connectionId
    ? `/api/databasus?connectionId=${encodeURIComponent(cfg.connectionId)}`
    : null;
  const { data, error, load } = useServiceData<DatabasusData>(url, 60_000);
  const databases = data?.databases ?? [];
  const backups = data?.backups ?? [];
  const latestByDb = new Map<string, DatabasusData["backups"][number]>();
  for (const b of backups) {
    if (!latestByDb.has(b.databaseId)) latestByDb.set(b.databaseId, b);
  }
  const statusDot = (s: string) =>
    s === "COMPLETED"
      ? "bg-success"
      : s === "FAILED"
        ? "bg-error"
        : s === "IN_PROGRESS"
          ? "bg-warning animate-pulse"
          : "bg-base-content/30";

  return (
    <Frame
      icon={<Database className="size-4" />}
      title={cfg.title || t("widgetType.databasus")}
      showTitle={cfg.showTitle}
      onRefresh={load}
      ready={Boolean(cfg.connectionId)}
      error={error}
      hasData={data !== null}
      noConnectionText={t("databasus.noConnection")}
      emptyText={data && databases.length === 0 ? t("databasus.empty") : undefined}
    >
      <div className="min-h-0 flex-1 overflow-auto pr-0.5">
        <ul className="flex flex-col gap-1.5">
          {databases.map((db) => {
            const last = latestByDb.get(db.id);
            return (
              <li
                key={db.id}
                className="rounded-box border border-base-300 bg-base-200/50 px-2 py-1.5"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`size-2 shrink-0 rounded-full ${last ? statusDot(last.status) : "bg-base-content/30"}`}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate font-medium text-sm">{db.name}</span>
                  {last && (
                    <span className="shrink-0 text-[11px] text-base-content/60 tabular-nums">
                      {last.createdAt
                        ? new Date(last.createdAt).toLocaleString(locale, {
                            day: "2-digit",
                            month: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : ""}
                    </span>
                  )}
                </div>
                <p className="truncate pt-0.5 text-[10px] text-base-content/45">
                  {last
                    ? `${last.status}${last.sizeMb !== null ? ` · ${last.sizeMb.toFixed(1)} MB` : ""}${last.failMessage ? ` · ${last.failMessage}` : ""}`
                    : t("databasus.noBackups")}
                </p>
              </li>
            );
          })}
        </ul>
        {backups.length > 0 && (
          <>
            <p className="px-1 pt-1.5 font-medium text-[11px] text-base-content/50 uppercase tracking-wide">
              {t("databasus.recent")}
            </p>
            <ul>
              {backups.slice(0, 10).map((b) => {
                const dbName = databases.find((d) => d.id === b.databaseId)?.name ?? b.databaseId;
                return (
                  <li key={b.id} className="flex items-center gap-2 px-1 py-0.5 text-xs">
                    <span
                      className={`size-2 shrink-0 rounded-full ${statusDot(b.status)}`}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate">{dbName}</span>
                    <span className="shrink-0 tabular-nums text-base-content/50">
                      {b.createdAt
                        ? new Date(b.createdAt).toLocaleString(locale, {
                            day: "2-digit",
                            month: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : ""}
                      {b.sizeMb !== null ? ` · ${b.sizeMb.toFixed(1)} MB` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </Frame>
  );
}

// ── Zerobyte ──────────────────────────────────────────────────────────────────────────────────

interface ZerobyteData {
  repositories: Array<{
    id: string;
    name: string;
    backend: string;
    status?: string;
    lastError?: string;
  }>;
  backups: Array<{
    id: string;
    repositoryId: string;
    status: string;
    createdAt: string;
    name?: string;
    error?: string;
  }>;
}

export function ZerobyteWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const cfg = configOf(config);
  const url = cfg.connectionId
    ? `/api/zerobyte?connectionId=${encodeURIComponent(cfg.connectionId)}`
    : null;
  const { data, error, load } = useServiceData<ZerobyteData>(url, 60_000);
  const repositories = data?.repositories ?? [];
  const backups = data?.backups ?? [];
  const backupDot = (s: string) =>
    /fail|error/i.test(s)
      ? "bg-error"
      : /complete|success|done|ok/i.test(s)
        ? "bg-success"
        : "bg-warning";

  return (
    <Frame
      icon={<Archive className="size-4" />}
      title={cfg.title || t("widgetType.zerobyte")}
      showTitle={cfg.showTitle}
      onRefresh={load}
      ready={Boolean(cfg.connectionId)}
      error={error}
      hasData={data !== null}
      noConnectionText={t("zerobyte.noConnection")}
      emptyText={data && repositories.length === 0 ? t("zerobyte.empty") : undefined}
    >
      <div className="min-h-0 flex-1 overflow-auto pr-0.5">
        <ul className="flex flex-col gap-1.5">
          {repositories.map((repo) => (
            <li
              key={repo.id}
              className="flex items-center gap-2 rounded-box border border-base-300 bg-base-200/50 px-2 py-1.5"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium text-sm">{repo.name}</span>
                {(repo.backend || repo.status) && (
                  <span className="truncate text-[10px] text-base-content/45">
                    {[repo.backend, repo.status].filter(Boolean).join(" · ")}
                  </span>
                )}
                {repo.lastError && (
                  <span className="truncate text-[10px] text-error/80">{repo.lastError}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
        {backups.length > 0 && (
          <>
            <p className="px-1 pt-1.5 font-medium text-[11px] text-base-content/50 uppercase tracking-wide">
              {t("zerobyte.recent")}
            </p>
            <ul>
              {backups.slice(0, 10).map((b) => {
                const repoName =
                  repositories.find((r) => r.id === b.repositoryId)?.name ?? b.repositoryId;
                const label = b.name || repoName;
                return (
                  <li key={b.id} className="flex items-center gap-2 px-1 py-0.5 text-xs">
                    <span
                      className={`size-2 shrink-0 rounded-full ${backupDot(b.status)}`}
                      aria-hidden
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate">{label}</span>
                      {b.name && repoName && repoName !== label && (
                        <span className="truncate text-[10px] text-base-content/45">
                          {repoName}
                        </span>
                      )}
                      {b.error && (
                        <span className="truncate text-[10px] text-error/80">{b.error}</span>
                      )}
                    </span>
                    <span className="shrink-0 tabular-nums text-base-content/50">
                      {b.status}
                      {b.createdAt && !Number.isNaN(Date.parse(b.createdAt))
                        ? ` · ${new Date(b.createdAt).toLocaleString(locale, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`
                        : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </Frame>
  );
}
