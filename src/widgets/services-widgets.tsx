"use client";

/**
 * HomeHub — the Traefik, CrowdSec, Databasus and Zerobyte widgets.
 *
 * Each reads its service through our own /api/<service> route on a poll and renders the
 * same small language as the rest of the panel: metric cards on top, honest lists below.
 */

import { Archive, Database, Globe, ShieldAlert, ShieldCheck, ShieldOff, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { memo, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useConfirm } from "@/components/providers/confirm-provider";
import { Tooltip } from "@/components/tooltip";
import { WidgetCaption } from "@/widgets/widget-caption";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

function useServiceData<T>(url: string | null, pollMs: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  const pending = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    const current = ++generation.current;
    pending.current?.abort();
    if (!url) return;
    const controller = new AbortController();
    pending.current = controller;
    try {
      const res = await fetch(url, { signal: controller.signal });
      const json = (await res.json()) as T & { message?: string };
      if (!res.ok) throw new Error(json.message ?? "error");
      if (current !== generation.current || controller.signal.aborted) return;
      setData(json);
      setError(null);
    } catch (err) {
      if (current !== generation.current || controller.signal.aborted) return;
      setError((err as Error).message);
    }
  }, [url]);
  useEffect(() => {
    setData(null);
    setError(null);
    void load();
    const refresh = () => {
      if (!document.hidden) void load();
    };
    const id = window.setInterval(refresh, pollMs);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
      generation.current++;
      pending.current?.abort();
    };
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
      {error && (
        <p role="alert" className="px-2 text-error text-xs">
          {error}
        </p>
      )}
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

type StatusTone = "success" | "error" | "warning" | "neutral";

const PILL_TONES: Record<StatusTone, string> = {
  success: "bg-success/15 text-success",
  error: "bg-error/15 text-error",
  warning: "bg-warning/15 text-warning",
  neutral: "bg-base-content/10 text-base-content/60",
};

const DOT_TONES: Record<StatusTone, string> = {
  success: "bg-success",
  error: "bg-error",
  warning: "bg-warning animate-pulse",
  neutral: "bg-base-content/30",
};

/** A small coloured status pill — the shared "did it succeed" readout of the backup widgets. */
function StatusPill({ text, tone }: { text: string; tone: StatusTone }) {
  return (
    <span
      className={`shrink-0 rounded-full px-1.5 py-0.5 font-medium text-[10px] ${PILL_TONES[tone]}`}
    >
      {text}
    </span>
  );
}

/** Compact byte size ("1.5 GB") for the Zerobyte snapshot sizes. */
function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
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
    id: number;
    value: string;
    scope: string;
    type: string;
    origin: string;
    scenario: string;
    duration: string;
    durationMs: number | null;
    expiresAt: number | null;
    country?: string;
    asn?: string;
    asName?: string;
  }>;
  /** Whether the connection secret carries machine credentials (the unban button). */
  canUnban?: boolean;
  /** Expired decisions the stream carried alongside the active ones. */
  deletedCount?: number;
}

interface GroupedDecision {
  /** The group's representative row: its longest-running decision. */
  rep: CrowdsecData["decisions"][number];
  count: number;
  ids: number[];
}

/** One row per distinct value: repeated addresses collapse into a single row + count badge. */
function groupDecisionsByValue(list: CrowdsecData["decisions"]): GroupedDecision[] {
  const byValue = new Map<string, GroupedDecision>();
  for (const d of list) {
    const existing = byValue.get(d.value);
    if (!existing) {
      byValue.set(d.value, { rep: d, count: 1, ids: d.id > 0 ? [d.id] : [] });
      continue;
    }
    existing.count++;
    if (d.id > 0) existing.ids.push(d.id);
    if ((d.expiresAt ?? -1) > (existing.rep.expiresAt ?? -1)) existing.rep = d;
  }
  return [...byValue.values()];
}

interface DecisionRowProps {
  rowKey: string;
  decision: CrowdsecData["decisions"][number];
  /** Full country name for the locale ("" when unknown) — the hover details. */
  countryLabel: string;
  /** Formatted remaining time, recomputed by the parent every second. */
  remainingLabel: string;
  /** How many decisions share this value (the count badge right of the address). */
  ipCount: number;
  groupIds: number[];
  groupIdsKey: string;
  expanded: boolean;
  canUnban: boolean;
  busy: boolean;
  connectionId: string;
  locale: string;
  onToggle: (key: string) => void;
  onUnbanAll: (connectionId: string, decisionIds: number[], value: string) => void;
}

/**
 * One decision row. Memoized with a field comparator: the parent ticks every second
 * and polls every 30 s with tens of thousands of rows, so a row only re-renders when
 * something it actually shows changed (its remaining-time label included).
 */
const DecisionRow = memo(
  function DecisionRow(props: DecisionRowProps) {
    const t = useTranslations();
    const { decision: d } = props;
    const detailRows: Array<[string, string]> = [
      [t("crowdsec.fType"), d.type],
      [t("crowdsec.fScope"), d.scope],
      [t("crowdsec.fOrigin"), d.origin],
      [t("crowdsec.fScenario"), d.scenario],
      ...(props.countryLabel
        ? [[t("crowdsec.fCountry"), props.countryLabel] as [string, string]]
        : []),
      ...(d.asn
        ? [
            [t("crowdsec.fAsn"), `AS${d.asn}${d.asName ? ` · ${d.asName}` : ""}`] as [
              string,
              string,
            ],
          ]
        : []),
      [t("crowdsec.fDuration"), d.duration],
      [
        t("crowdsec.fExpires"),
        d.expiresAt !== null
          ? new Date(d.expiresAt).toLocaleString(props.locale, {
              day: "2-digit",
              month: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            })
          : "—",
      ],
    ];
    return (
      <li className="rounded-field px-1 py-1 hover:bg-base-200/60">
        <Tooltip
          className="block w-full"
          label={
            <span className="flex flex-col gap-0.5 text-left">
              {detailRows.map(([label, value]) => (
                <span key={label}>
                  <span className="text-base-content/50">{label}: </span>
                  <span className="font-mono">{value || "—"}</span>
                </span>
              ))}
            </span>
          }
        >
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate font-mono text-sm">{d.value}</span>
            {props.ipCount > 1 && (
              <span className="shrink-0 rounded-full bg-base-content/10 px-1.5 py-0.5 font-medium text-[10px] text-base-content/70 tabular-nums">
                {props.ipCount}
              </span>
            )}
            <button
              type="button"
              aria-expanded={props.expanded}
              aria-label={t("crowdsec.unbanLabel")}
              className={`shrink-0 cursor-pointer rounded-full px-1.5 py-0.5 font-medium text-[10px] ${d.type === "ban" ? "bg-error/15 text-error" : "bg-warning/15 text-warning"} ${props.expanded ? "ring-1 ring-current" : ""}`}
              onClick={() => props.onToggle(props.rowKey)}
            >
              {d.type || "—"}
            </button>
            <span className="shrink-0 text-[11px] text-base-content/60 tabular-nums">
              {props.remainingLabel}
            </span>
          </div>
          {props.expanded && (
            <div className="flex items-center gap-2 pt-1 pl-1">
              {props.canUnban && props.groupIds.length > 0 ? (
                <button
                  type="button"
                  className="btn btn-error btn-xs gap-1"
                  disabled={props.busy}
                  onClick={() => props.onUnbanAll(props.connectionId, props.groupIds, d.value)}
                >
                  <ShieldOff className="size-3.5" />
                  {t("crowdsec.unbanLabel")}
                </button>
              ) : (
                <span className="text-[10px] text-base-content/45">{t("crowdsec.unbanHint")}</span>
              )}
            </div>
          )}
        </Tooltip>
      </li>
    );
  },
  (prev, next) =>
    prev.rowKey === next.rowKey &&
    prev.decision.id === next.decision.id &&
    prev.decision.value === next.decision.value &&
    prev.decision.type === next.decision.type &&
    prev.decision.scope === next.decision.scope &&
    prev.decision.origin === next.decision.origin &&
    prev.decision.scenario === next.decision.scenario &&
    prev.decision.duration === next.decision.duration &&
    prev.decision.expiresAt === next.decision.expiresAt &&
    prev.decision.asn === next.decision.asn &&
    prev.decision.asName === next.decision.asName &&
    prev.countryLabel === next.countryLabel &&
    prev.remainingLabel === next.remainingLabel &&
    prev.ipCount === next.ipCount &&
    prev.groupIdsKey === next.groupIdsKey &&
    prev.expanded === next.expanded &&
    prev.canUnban === next.canUnban &&
    prev.busy === next.busy &&
    prev.connectionId === next.connectionId &&
    prev.locale === next.locale,
);

export function CrowdsecWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const confirm = useConfirm();
  const cfg = configOf(config);
  const url = cfg.connectionId
    ? `/api/crowdsec?connectionId=${encodeURIComponent(cfg.connectionId)}`
    : null;
  const { data, error, load } = useServiceData<CrowdsecData>(url, 30_000);
  const decisions = useMemo(() => data?.decisions ?? [], [data]);
  // Distinct source countries across the whole decision list (from the geo lookup).
  const countryRows = useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of decisions)
      if (d.country) counts.set(d.country, (counts.get(d.country) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [decisions]);
  const groupedDecisions = useMemo(() => groupDecisionsByValue(decisions), [decisions]);
  const [decisionPage, setDecisionPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(groupedDecisions.length / 50));
  const currentPage = Math.min(decisionPage, pageCount - 1);
  // biome-ignore lint/correctness/useExhaustiveDependencies: changing the connection resets pagination
  useEffect(() => {
    setDecisionPage(0);
  }, [url]);
  const canUnban = data?.canUnban === true;
  const [unbanningId, setUnbanningId] = useState<number | null>(null);
  const [unbanError, setUnbanError] = useState<string | null>(null);
  // The IP/range check box under the counters.
  const [checkValue, setCheckValue] = useState("");
  const [checkResults, setCheckResults] = useState<CrowdsecData["decisions"] | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);

  // Partial-address search over the already-loaded list: even a single digit matches,
  // where LAPI's own ip= filter demands a complete address and errors out otherwise.
  function runCheck(event: React.FormEvent) {
    event.preventDefault();
    const query = checkValue.trim().toLowerCase();
    if (!query) return;
    setCheckError(null);
    setCheckResults(decisions.filter((d) => d.value.toLowerCase().includes(query)));
  }
  // The row whose type pill was clicked (reveals the unban action).
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  // Ticking clock for the live remaining-ban countdown.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Full country names ("US" → "США") in the viewer's locale, for the hover details.
  const regionDisplay = useMemo(() => {
    try {
      return new Intl.DisplayNames([locale], { type: "region" });
    } catch {
      return null;
    }
  }, [locale]);
  const countryName = (code: string) => {
    if (!code) return code;
    try {
      return regionDisplay?.of(code) ?? code;
    } catch {
      return code;
    }
  };

  function formatRemaining(ms: number): string {
    if (ms <= 0) return t("crowdsec.expired");
    const totalSec = Math.floor(ms / 1000);
    const days = Math.floor(totalSec / 86_400);
    const hours = Math.floor((totalSec % 86_400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${String(mins).padStart(2, "0")}m`;
    if (mins > 0) return `${mins}m ${String(secs).padStart(2, "0")}s`;
    return `${secs}s`;
  }

  const groupedCheckResults = useMemo(
    () => (checkResults ? groupDecisionsByValue(checkResults) : null),
    [checkResults],
  );

  // Still-running bans right now (the ticking clock drops them as they expire).
  const currentBans = decisions.filter(
    (d) => d.type === "ban" && (d.expiresAt === null || d.expiresAt > nowMs),
  ).length;

  /** Unbans every decision of one address (the grouped row's action). */
  async function unbanAll(connectionId: string, decisionIds: number[], value: string) {
    if (unbanningId !== null || decisionIds.length === 0) return;
    const ok = await confirm({
      title: t("crowdsec.unbanTitle"),
      description:
        decisionIds.length > 1
          ? t("crowdsec.unbanConfirmMany", { value, count: decisionIds.length })
          : t("crowdsec.unbanConfirm", { value }),
      confirmLabel: t("crowdsec.unbanLabel"),
    });
    if (!ok) return;
    setUnbanningId(decisionIds[0] ?? null);
    setUnbanError(null);
    try {
      for (const decisionId of decisionIds) {
        const res = await fetch("/api/crowdsec", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ connectionId, decisionId }),
        });
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        if (!res.ok) throw new Error(body.message ?? "error");
      }
      setSelectedKey(null);
      await load();
    } catch (err) {
      setUnbanError((err as Error).message);
      await load();
    } finally {
      setUnbanningId(null);
    }
  }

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
        <StatCard
          label={t("crowdsec.total")}
          value={String(decisions.length + (data?.deletedCount ?? 0))}
        />
        <StatCard label={t("crowdsec.current")} value={String(currentBans)} />
        {countryRows.length > 0 ? (
          <Tooltip
            className="block min-w-0"
            label={
              <span className="flex flex-col gap-0.5 whitespace-nowrap">
                {countryRows.slice(0, 15).map(([country, count]) => (
                  <span key={country} className="flex items-center justify-between gap-4">
                    <span>{countryName(country)}</span>
                    <span className="tabular-nums">{count}</span>
                  </span>
                ))}
              </span>
            }
          >
            <StatCard label={t("crowdsec.countries")} value={String(countryRows.length)} />
          </Tooltip>
        ) : (
          <StatCard label={t("crowdsec.countries")} value="—" />
        )}
      </div>
      <form onSubmit={(e) => void runCheck(e)} className="flex gap-1.5">
        <div className="relative min-w-0 flex-1">
          <input
            className="input input-sm w-full pr-8"
            value={checkValue}
            onChange={(e) => setCheckValue(e.target.value)}
            placeholder={t("crowdsec.checkPlaceholder")}
            aria-label={t("crowdsec.checkPlaceholder")}
          />
          {checkValue && (
            <button
              type="button"
              className="btn btn-circle btn-ghost btn-xs absolute top-1/2 right-1 -translate-y-1/2"
              aria-label={t("crowdsec.checkClear")}
              onClick={() => {
                setCheckValue("");
                setCheckResults(null);
                setCheckError(null);
              }}
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
        <button
          type="submit"
          className="btn btn-primary btn-sm shrink-0"
          disabled={!checkValue.trim()}
        >
          {t("crowdsec.checkButton")}
        </button>
      </form>
      {checkError && <p className="px-1 text-error text-xs">{checkError}</p>}
      {groupedCheckResults !== null &&
        (groupedCheckResults.length === 0 ? (
          <p className="px-1 text-[11px] text-base-content/60">{t("crowdsec.checkEmpty")}</p>
        ) : (
          <>
            <ul className="flex flex-col gap-1">
              {groupedCheckResults.slice(0, 5).map((g) => {
                const d = g.rep;
                return (
                  <li
                    key={d.value}
                    className="flex items-center gap-2 rounded-field bg-base-200/60 px-2 py-1 text-xs"
                  >
                    <span className="min-w-0 flex-1 truncate font-mono">{d.value}</span>
                    {g.count > 1 && (
                      <span className="shrink-0 rounded-full bg-base-content/10 px-1.5 py-0.5 font-medium text-[10px] text-base-content/70 tabular-nums">
                        {g.count}
                      </span>
                    )}
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 font-medium text-[10px] ${d.type === "ban" ? "bg-error/15 text-error" : "bg-warning/15 text-warning"}`}
                    >
                      {d.type || "—"}
                    </span>
                    <span className="shrink-0 text-[11px] text-base-content/60 tabular-nums">
                      {d.expiresAt !== null
                        ? formatRemaining(d.expiresAt - nowMs)
                        : d.duration || "—"}
                    </span>
                  </li>
                );
              })}
            </ul>
            {groupedCheckResults.length > 5 && (
              <p className="px-1 text-[11px] text-base-content/50">
                {t("crowdsec.checkMore", { count: groupedCheckResults.length - 5 })}
              </p>
            )}
          </>
        ))}
      {unbanError && <p className="px-1 text-error text-xs">{unbanError}</p>}
      <ul className="min-h-0 flex-1 overflow-auto pr-0.5">
        {groupedDecisions.slice(currentPage * 50, currentPage * 50 + 50).map((g) => {
          const d = g.rep;
          const key = d.value;
          return (
            <DecisionRow
              key={key}
              rowKey={key}
              decision={d}
              countryLabel={d.country ? countryName(d.country) : ""}
              remainingLabel={
                d.expiresAt !== null ? formatRemaining(d.expiresAt - nowMs) : d.duration || "—"
              }
              ipCount={g.count}
              groupIds={g.ids}
              groupIdsKey={g.ids.join(",")}
              expanded={selectedKey === key}
              canUnban={canUnban}
              busy={unbanningId !== null}
              connectionId={cfg.connectionId}
              locale={locale}
              onToggle={(k) => setSelectedKey((prev) => (prev === k ? null : k))}
              onUnbanAll={unbanAll}
            />
          );
        })}
      </ul>
      {pageCount > 1 && (
        <div className="flex shrink-0 items-center justify-between gap-2 text-xs">
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            disabled={currentPage === 0}
            onClick={() => setDecisionPage(currentPage - 1)}
          >
            {t("crowdsec.previousPage")}
          </button>
          <span className="tabular-nums">
            {t("crowdsec.page", { current: currentPage + 1, total: pageCount })}
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            disabled={currentPage + 1 >= pageCount}
            onClick={() => setDecisionPage(currentPage + 1)}
          >
            {t("crowdsec.nextPage")}
          </button>
        </div>
      )}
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
  // One card per database — its latest backup only. The full daily history made the
  // same database repeat down the list, which reads as duplicates.
  const allBackups = [...new Map((data?.backups ?? []).map((b) => [b.id, b])).values()].sort(
    (a, b) => b.createdAt.localeCompare(a.createdAt),
  );
  const latestByDb = new Map<string, DatabasusData["backups"][number]>();
  const previousByDb = new Map<string, DatabasusData["backups"][number]>();
  for (const b of allBackups) {
    if (!latestByDb.has(b.databaseId)) latestByDb.set(b.databaseId, b);
    else if (!previousByDb.has(b.databaseId)) previousByDb.set(b.databaseId, b);
  }
  // The API carries no schedule for a database, so the next run is inferred from the
  // spacing of the last two backups (rolled forward past "now" when it is overdue).
  const nextRunOf = (b: DatabasusData["backups"][number]): string => {
    const prev = previousByDb.get(b.databaseId);
    const lastMs = Date.parse(b.createdAt);
    if (!prev || Number.isNaN(lastMs)) return "";
    const prevMs = Date.parse(prev.createdAt);
    if (Number.isNaN(prevMs)) return "";
    const interval = lastMs - prevMs;
    if (interval <= 0) return "";
    let next = lastMs + interval;
    let guard = 0;
    while (next <= Date.now() && guard++ < 400) next += interval;
    return new Date(next).toISOString();
  };
  const backups = [...latestByDb.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const completed = backups.filter((b) => b.status === "COMPLETED").length;
  const failed = backups.filter((b) => b.status === "FAILED").length;
  const dbNameOf = (databaseId: string) =>
    databases.find((d) => d.id === databaseId)?.name ?? databaseId;
  const statusMeta = (s: string): { label: string; tone: StatusTone } => {
    switch (s) {
      case "COMPLETED":
        return { label: t("databasus.statusCompleted"), tone: "success" };
      case "FAILED":
        return { label: t("databasus.statusFailed"), tone: "error" };
      case "IN_PROGRESS":
        return { label: t("databasus.statusInProgress"), tone: "warning" };
      case "CANCELED":
        return { label: t("databasus.statusCanceled"), tone: "neutral" };
      default:
        return { label: s || "—", tone: "neutral" };
    }
  };
  const fmtDate = (iso: string) =>
    iso && !Number.isNaN(Date.parse(iso))
      ? new Date(iso).toLocaleString(locale, {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "";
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
      emptyText={data && backups.length === 0 ? t("databasus.empty") : undefined}
    >
      <div className="grid grid-cols-3 gap-1.5">
        <StatCard label={t("databasus.total")} value={String(backups.length)} />
        <StatCard label={t("databasus.ok")} value={String(completed)} />
        <StatCard label={t("databasus.failed")} value={String(failed)} />
      </div>
      <ul className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-auto pr-0.5">
        {backups.map((b) => {
          const meta = statusMeta(b.status);
          const lastAt = fmtDate(b.createdAt);
          const nextAt = fmtDate(nextRunOf(b));
          const sub = [
            lastAt ? `${t("databasus.lastRun")}: ${lastAt}` : "",
            nextAt ? `${t("databasus.nextRun")}: ${nextAt}` : "",
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <li
              key={b.id}
              className="rounded-box border border-base-300 bg-base-200/50 px-2 py-1.5"
            >
              <div className="flex items-center gap-2">
                <span
                  className={`size-2 shrink-0 rounded-full ${DOT_TONES[meta.tone]}`}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate font-medium text-sm">
                  {dbNameOf(b.databaseId)}
                  {b.sizeMb !== null ? ` - ${b.sizeMb.toFixed(1)} MB` : ""}
                </span>
                {b.failMessage ? (
                  <Tooltip
                    label={
                      <span className="block max-w-sm whitespace-normal">{b.failMessage}</span>
                    }
                  >
                    <StatusPill text={meta.label} tone={meta.tone} />
                  </Tooltip>
                ) : (
                  <StatusPill text={meta.label} tone={meta.tone} />
                )}
              </div>
              {sub && (
                <p className="truncate pt-0.5 text-[10px] text-base-content/60 tabular-nums">
                  {sub}
                </p>
              )}
            </li>
          );
        })}
      </ul>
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
    enabled?: boolean;
    nextBackupAt?: string;
    error?: string;
    sizeBytes?: number | null;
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
  // One card per backup schedule: dedupe by id, errors and recent runs first.
  const backups = [...new Map((data?.backups ?? []).map((b) => [b.id, b])).values()].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  const okCount = backups.filter((b) => b.status === "success").length;
  const failedCount = backups.filter((b) => b.status === "error").length;
  const repoNameOf = (repositoryId: string) =>
    repositories.find((r) => r.id === repositoryId)?.name ?? repositoryId;
  const statusMeta = (s: string): { label: string; tone: StatusTone } => {
    switch (s) {
      case "success":
        return { label: t("zerobyte.statusSuccess"), tone: "success" };
      case "error":
        return { label: t("zerobyte.statusError"), tone: "error" };
      case "in_progress":
        return { label: t("zerobyte.statusInProgress"), tone: "warning" };
      case "warning":
        return { label: t("zerobyte.statusWarning"), tone: "warning" };
      case "":
        return { label: t("zerobyte.statusNone"), tone: "neutral" };
      default:
        return { label: s, tone: "neutral" };
    }
  };
  const fmtDate = (iso: string | undefined) =>
    iso && !Number.isNaN(Date.parse(iso))
      ? new Date(iso).toLocaleString(locale, {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "";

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
      emptyText={data && backups.length === 0 ? t("zerobyte.empty") : undefined}
    >
      <div className="grid grid-cols-3 gap-1.5">
        <StatCard label={t("zerobyte.total")} value={String(backups.length)} />
        <StatCard label={t("zerobyte.ok")} value={String(okCount)} />
        <StatCard label={t("zerobyte.failed")} value={String(failedCount)} />
      </div>
      <ul className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-auto pr-0.5">
        {backups.map((b) => {
          const meta = statusMeta(b.status);
          const repoName = repoNameOf(b.repositoryId);
          const label = b.name || repoName;
          const lastAt = fmtDate(b.createdAt);
          const nextAt = fmtDate(b.nextBackupAt);
          return (
            <li
              key={b.id}
              className="rounded-box border border-base-300 bg-base-200/50 px-2 py-1.5"
            >
              <div className="flex items-center gap-2">
                <span
                  className={`size-2 shrink-0 rounded-full ${DOT_TONES[meta.tone]}`}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate font-medium text-sm">
                  {label}
                  {b.sizeBytes != null ? ` - ${formatBytes(b.sizeBytes)}` : ""}
                </span>
                {b.enabled === false && <StatusPill text={t("zerobyte.disabled")} tone="neutral" />}
                {/* The full error text lives on the pill's hover — inline it only ever truncated. */}
                {b.error ? (
                  <Tooltip
                    label={<span className="block max-w-sm whitespace-normal">{b.error}</span>}
                  >
                    <StatusPill text={meta.label} tone={meta.tone} />
                  </Tooltip>
                ) : (
                  <StatusPill text={meta.label} tone={meta.tone} />
                )}
              </div>
              <p className="truncate pt-0.5 text-[10px] text-base-content/60 tabular-nums">
                {[
                  b.name && repoName !== label ? repoName : "",
                  lastAt ? `${t("zerobyte.lastRun")}: ${lastAt}` : "",
                  nextAt ? `${t("zerobyte.nextRun")}: ${nextAt}` : "",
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

// ── AdGuard Home ────────────────────────────────────────────────────────────────────────────────

interface AdguardData {
  status: { version: string; protectionEnabled: boolean };
  stats: { queries: number; blocked: number; blockedPercent: number; avgMs: number | null };
  queries: Array<{
    domain: string;
    client: string;
    at: number;
    reason: string;
    category: "blocked" | "allowed" | "rewritten";
    answer: string;
    upstream: string;
  }>;
}

export function AdguardWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const cfg = configOf(config);
  const url = cfg.connectionId
    ? `/api/adguard?connectionId=${encodeURIComponent(cfg.connectionId)}`
    : null;
  const { data, error, load } = useServiceData<AdguardData>(url, 30_000);
  const [toggling, setToggling] = useState(false);
  const [toggleError, setToggleError] = useState<string | null>(null);

  const enabled = data?.status.protectionEnabled ?? false;
  const fmtInt = (n: number) => new Intl.NumberFormat(locale).format(n);
  // Time of day only — the row already carries domain and client; the date is noise.
  const fmtTime = (at: number) =>
    at > 0 ? new Date(at).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }) : "";

  async function toggle(next: boolean) {
    if (toggling) return;
    setToggling(true);
    setToggleError(null);
    try {
      const res = await fetch("/api/adguard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ connectionId: cfg.connectionId, enabled: next }),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) throw new Error(body.message ?? "error");
      await load();
    } catch (err) {
      setToggleError((err as Error).message);
    } finally {
      setToggling(false);
    }
  }

  return (
    <Frame
      icon={<ShieldCheck className="size-4" />}
      title={cfg.title || t("widgetType.adguard")}
      showTitle={cfg.showTitle}
      onRefresh={load}
      ready={Boolean(cfg.connectionId)}
      error={error}
      hasData={data !== null}
      noConnectionText={t("adguard.noConnection")}
    >
      <div className="grid grid-cols-2 gap-1.5">
        <div className="flex min-w-0 flex-col rounded-box bg-gradient-to-br from-success/25 via-success/5 to-transparent px-2 py-1.5">
          <span className="truncate text-[10px] text-base-content/60 uppercase tracking-wide">
            {t("adguard.queries")}
          </span>
          <span className="truncate font-medium text-base tabular-nums">
            {data ? fmtInt(data.stats.queries) : "—"}
          </span>
        </div>
        <div className="flex min-w-0 flex-col rounded-box bg-gradient-to-br from-error/25 via-error/5 to-transparent px-2 py-1.5">
          <span className="truncate text-[10px] text-base-content/60 uppercase tracking-wide">
            {t("adguard.blocked")}
          </span>
          <span className="truncate font-medium text-base tabular-nums">
            {data ? fmtInt(data.stats.blocked) : "—"}
          </span>
          {data && (
            <span className="truncate text-[10px] text-base-content/50 tabular-nums">
              {data.stats.blockedPercent.toFixed(1)}%
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2 px-1">
        <span
          className={`size-2 shrink-0 rounded-full ${enabled ? "bg-success" : "bg-error"}`}
          aria-hidden
        />
        <span className="text-xs text-base-content/60">
          {data?.stats.avgMs !== null && data?.stats.avgMs !== undefined
            ? `${t("adguard.avgTime")}: ${data.stats.avgMs} ms`
            : ""}
        </span>
        <button
          type="button"
          className={
            enabled
              ? "btn btn-sm ml-auto border border-base-300 bg-base-200/70"
              : "btn btn-success btn-sm ml-auto"
          }
          disabled={toggling || !data}
          onClick={() => void toggle(!enabled)}
        >
          {enabled ? t("adguard.disableProtection") : t("adguard.enableProtection")}
        </button>
      </div>
      {toggleError && <p className="px-1 text-error text-xs">{toggleError}</p>}
      {data && data.queries.length > 0 && (
        <>
          <p className="px-1 pt-1 font-medium text-[11px] text-base-content/50 uppercase tracking-wide">
            {t("adguard.recentQueries")}
          </p>
          <ul className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-auto pr-0.5">
            {data.queries.map((q) => {
              const categoryLabel =
                q.category === "blocked"
                  ? t("adguard.catBlocked")
                  : q.category === "rewritten"
                    ? t("adguard.catRewritten")
                    : q.category === "allowed"
                      ? t("adguard.catAllowed")
                      : t("adguard.catPlain");
              const domainClass =
                q.category === "blocked"
                  ? "text-error"
                  : q.category === "rewritten"
                    ? "text-warning"
                    : q.category === "allowed"
                      ? "text-success"
                      : "";
              const rowTint =
                q.category === "blocked"
                  ? "bg-error/5"
                  : q.category === "rewritten"
                    ? "bg-warning/5"
                    : "";
              const detailRows: Array<[string, string]> = [
                [t("adguard.fDomain"), q.domain],
                [t("adguard.fType"), q.reason ? `${categoryLabel} (${q.reason})` : categoryLabel],
                [t("adguard.fClient"), q.client],
                [t("adguard.fTime"), q.at > 0 ? fmtTime(q.at) : ""],
                [t("adguard.fAnswer"), q.answer],
                [t("adguard.fUpstream"), q.upstream],
              ];
              return (
                <li
                  key={`${q.domain}-${q.at}-${q.client}-${q.reason}`}
                  className={`rounded-field px-1 py-0.5 ${rowTint}`}
                >
                  <Tooltip
                    className="block w-full"
                    label={
                      <span className="flex flex-col gap-0.5 text-left">
                        {detailRows.map(([label, value]) => (
                          <span key={label}>
                            <span className="text-base-content/50">{label}: </span>
                            <span className="font-mono">{value || "—"}</span>
                          </span>
                        ))}
                      </span>
                    }
                  >
                    <div className="flex items-center gap-2 text-xs">
                      <span className={`min-w-0 flex-1 truncate font-mono ${domainClass}`}>
                        {q.domain}
                      </span>
                      {q.client && (
                        <span className="shrink-0 text-base-content/50">{q.client}</span>
                      )}
                      {q.at > 0 && (
                        <span className="shrink-0 text-base-content/50 tabular-nums">
                          {fmtTime(q.at)}
                        </span>
                      )}
                    </div>
                  </Tooltip>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Frame>
  );
}
