"use client";

/**
 * HomeHub — the "Status" widget.
 *
 * One widget, three modes:
 *   · checks   — watches a list of addresses and draws an availability bar from the check history
 *                (the old "Uptime" widget);
 *   · service  — asks one service through a connection and shows a light (the old "Infra" widget);
 *   · response — shows the raw answer of one request (the old "API" widget).
 */

import { Activity, ChevronRight, ExternalLink } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type CSSProperties, useCallback, useState } from "react";
import { Modal } from "@/components/modal";
import { Tooltip } from "@/components/tooltip";
import { chartArea, projectChartSeries, smoothChartPath } from "@/lib/chart-path";
import {
  UPTIME_DEFAULT_INTERVAL,
  UPTIME_HISTORY_SLOTS,
  type UptimeHistoryItem,
  type UptimeIncident,
  type UptimeSample,
  type UptimeState,
  uptimePercent,
} from "@/lib/uptime";
import { useServiceData } from "@/lib/use-service-data";
import { WidgetCaption } from "@/widgets/widget-caption";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

const POLL_MS = 60_000;
const BAR_WIDTH = 8;
const BAR_STEP = 10;
const HISTORY_WIDTH = (UPTIME_HISTORY_SLOTS - 1) * BAR_STEP + BAR_WIDTH;
const HISTORY_HEIGHT = 28;
const HISTORY_TARGETS = {
  gridTemplateColumns: `repeat(${UPTIME_HISTORY_SLOTS}, minmax(0, 1fr))`,
} as CSSProperties;
const BAR_COLORS = { up: "fill-success", warn: "fill-warning", down: "fill-error" } as const;
const STATE_LABELS = { up: "available", warn: "needsSignIn", down: "unavailable" } as const;
const PERIOD_LABELS = { day: "periodDay", week: "periodWeek", month: "periodMonth" } as const;

function percentClass(percent: number): string {
  if (percent >= 99) return "text-success";
  if (percent >= 90) return "text-warning";
  return "text-error";
}

/** Segment color: green — available, yellow — sign-in needed, red — unavailable. */
function sampleClass(state: UptimeState): string {
  if (state === "up") return "bg-success";
  if (state === "warn") return "bg-warning";
  return "bg-error";
}

export function StatusWidget({ config, id }: { config: Record<string, unknown>; id?: string }) {
  const mode = config.mode === "service" || config.mode === "response" ? config.mode : "checks";
  if (mode === "service") return <ServiceStatus config={config} />;
  if (mode === "response") return <ResponseStatus config={config} />;
  return <ChecksStatus config={config} id={id} />;
}

/** The caption of a status mode (its own title config, else the widget's name). */
function useStatusCaption(config: Record<string, unknown>, onRefresh: () => Promise<void> | void) {
  const t = useTranslations();
  const title = typeof config.title === "string" ? config.title : "";
  return (
    <WidgetCaption
      icon={<Activity className="size-4" aria-hidden="true" />}
      title={title || t("widgetType.status")}
      showTitle={config.showTitle !== false}
      onRefresh={onRefresh}
    />
  );
}

/** Mode "checks": a list of addresses with an availability bar from the check history. */
function ChecksStatus({ config, id }: { config: Record<string, unknown>; id?: string }) {
  const t = useTranslations();
  const url = id ? `/api/status?widgetId=${encodeURIComponent(id)}` : null;
  const { data, error, load, setData } = useServiceData<{ items: UptimeHistoryItem[] }>(
    url,
    POLL_MS,
  );
  const [checkError, setCheckError] = useState<string | null>(null);
  const [detailUrl, setDetailUrl] = useState<string | null>(null);
  const items = data?.items ?? [];
  const detail = items.find((item) => item.url === detailUrl);
  const loading = Boolean(id && !data && !error);
  const check = useCallback(async () => {
    if (!id) return;
    try {
      setCheckError(null);
      const response = await fetch("/api/status", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ widgetId: id }),
      });
      if (!response.ok) throw new Error();
      const history = (await response.json()) as { items: UptimeHistoryItem[] };
      setData(history);
      if (error) await load();
    } catch {
      setCheckError(t("common.genericError"));
    }
  }, [error, id, load, setData, t]);

  const caption = useStatusCaption(config, check);

  if (items.length === 0) {
    if (loading) {
      return (
        <div className="flex h-full flex-col gap-1">
          {caption}
          <div className="min-h-0 flex-1">
            <WidgetSkeleton rows={3} />
          </div>
        </div>
      );
    }
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <div className="flex flex-1 items-center justify-center p-2 text-center text-base-content/60 text-sm">
          {error ? t("status.checkError") : t("status.noAddresses")}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-1">
      {caption}
      {(checkError || error) && (
        <p role="alert" className="px-1 text-error text-xs">
          {checkError || error}
        </p>
      )}
      <ul className="hh-links flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-1">
        {items.map((item) => {
          const last = item.samples.at(-1);
          const dot = item.paused || !last ? "bg-base-content/30" : sampleClass(last.state);
          const day = item.windows.day;
          const percent = day.total ? uptimePercent(day.total, day.up) : null;
          return (
            <li key={item.url} className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${dot}`}
                  aria-hidden
                />
                <Tooltip
                  label={
                    item.certDaysLeft != null
                      ? `${item.url} · ${t("status.certDays", { count: item.certDaysLeft })}`
                      : item.url
                  }
                  className="min-w-0 flex-1"
                >
                  <button
                    type="button"
                    className="widget-no-drag flex w-full min-w-0 items-center gap-1 text-start text-sm hover:text-primary"
                    aria-label={t("status.openDetails", { label: item.label || item.url })}
                    onClick={() => setDetailUrl(item.url)}
                  >
                    <span className="truncate">{item.label || item.url}</span>
                    <ChevronRight className="size-3 shrink-0" aria-hidden />
                  </button>
                </Tooltip>
                {last?.latencyMs != null && (
                  <span className="shrink-0 text-base-content/50 text-xs tabular-nums">
                    {t("status.latency", { value: Math.round(last.latencyMs) })}
                  </span>
                )}
                {item.paused && (
                  <span className="shrink-0 rounded-field bg-base-200 px-1.5 py-0.5 text-xs">
                    {t("status.paused")}
                  </span>
                )}
                <Tooltip label={t("status.uptimeDay")} className="shrink-0">
                  <span
                    className={`text-xs tabular-nums ${percent === null ? "text-base-content/55" : percentClass(percent)}`}
                  >
                    {percent === null ? "—" : `${percent}%`}
                  </span>
                </Tooltip>
              </div>
              <StatusHistory samples={item.samples} />
            </li>
          );
        })}
      </ul>
      {detail && url && (
        <CheckDetails item={detail} historyUrl={url} onClose={() => setDetailUrl(null)} />
      )}
    </div>
  );
}

function StatusHistory({ samples }: { samples: UptimeSample[] }) {
  const t = useTranslations("status");
  const locale = useLocale();
  const offset = Math.max(0, UPTIME_HISTORY_SLOTS - samples.length);
  const slots = Array.from({ length: UPTIME_HISTORY_SLOTS }, (_, index) => {
    const sample = samples[index - offset];
    return { sample, x: index * BAR_STEP };
  });

  return (
    <div className="hh-status-history h-9 rounded-md bg-base-200/50 p-1">
      <div className="relative h-full">
        {/* Draw the whole row in one coordinate system so rounding does not split it into pairs. */}
        <svg
          className="block h-full w-full"
          viewBox={`0 0 ${HISTORY_WIDTH} ${HISTORY_HEIGHT}`}
          preserveAspectRatio="none"
          shapeRendering="geometricPrecision"
          aria-hidden="true"
        >
          {slots.map(({ x, sample }) => (
            <rect
              key={x}
              x={x}
              width={BAR_WIDTH}
              height={HISTORY_HEIGHT}
              rx={2}
              className={sample ? BAR_COLORS[sample.state] : "fill-base-300/70"}
            />
          ))}
        </svg>
        <div className="absolute inset-0 grid" style={HISTORY_TARGETS}>
          {slots.map(({ x, sample }) =>
            sample ? (
              <Tooltip
                key={x}
                label={[
                  t(STATE_LABELS[sample.state]),
                  sample.status === null ? null : `HTTP ${sample.status}`,
                  sample.latencyMs === null
                    ? null
                    : t("latency", { value: Math.round(sample.latencyMs) }),
                  new Date(sample.at).toLocaleString(locale),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              >
                <span className="block h-full" />
              </Tooltip>
            ) : (
              <span key={x} aria-hidden />
            ),
          )}
        </div>
      </div>
    </div>
  );
}

function CheckDetails({
  item,
  historyUrl,
  onClose,
}: {
  item: UptimeHistoryItem;
  historyUrl: string;
  onClose: () => void;
}) {
  const t = useTranslations("status");
  const locale = useLocale();
  const responseTimes = item.samples.map((sample) =>
    sample.status === null ? null : sample.latencyMs,
  );
  const { segments } = projectChartSeries(responseTimes, 320, 38);
  const lines = segments
    .filter((segment) => segment.length >= 2)
    .map((segment) => {
      const path = smoothChartPath(segment);
      return { path, area: chartArea(path, segment, 40) };
    });
  const last = item.samples.at(-1);
  return (
    <Modal title={item.label || item.url} onClose={onClose} size="lg">
      <div className="space-y-1">
        {/^https?:\/\//i.test(item.url) ? (
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex max-w-full items-baseline gap-1 break-all text-primary text-sm underline-offset-2 hover:underline focus-visible:underline"
          >
            {item.url}
            <ExternalLink className="size-3 shrink-0 self-center" aria-hidden="true" />
          </a>
        ) : (
          <p className="break-all text-base-content/65 text-sm">{item.url}</p>
        )}
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
          <strong>
            {item.paused ? t("paused") : last ? t(STATE_LABELS[last.state]) : t("noMeasurements")}
          </strong>
          {last && (
            <span className="text-base-content/65">{new Date(last.at).toLocaleString(locale)}</span>
          )}
          {item.certDaysLeft !== null && (
            <span className="text-base-content/65">
              {t("certDays", { count: item.certDaysLeft })}
            </span>
          )}
        </p>
        <p className="text-base-content/65 text-xs">
          {t("checkPolicy", {
            interval: item.intervalMinutes ?? UPTIME_DEFAULT_INTERVAL,
            retries: item.retries ?? 0,
          })}
        </p>
      </div>
      <dl className="grid grid-cols-3 gap-2">
        {(["day", "week", "month"] as const).map((period) => {
          const { total, up } = item.windows[period];
          const percent = total ? uptimePercent(total, up) : null;
          return (
            <div key={period} className="min-w-0 rounded-field bg-base-200/60 p-2">
              <dt className="text-base-content/70 text-xs">{t(PERIOD_LABELS[period])}</dt>
              <dd
                className={`font-semibold tabular-nums ${percent === null ? "" : percentClass(percent)}`}
              >
                {percent === null ? "—" : `${percent}%`}
              </dd>
              {total > 0 && (
                <dd className="text-base-content/65 text-xs">
                  {t("successfulChecks", { up, total })}
                </dd>
              )}
            </div>
          );
        })}
      </dl>
      {lines.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-medium text-sm">{t("responseHistory")}</h3>
          <svg viewBox="0 0 320 40" preserveAspectRatio="none" className="h-16 w-full" aria-hidden>
            <path d={lines.map(({ area }) => area).join(" ")} className="fill-primary/10" />
            <path
              d={lines.map(({ path }) => path).join(" ")}
              className="stroke-primary"
              fill="none"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </section>
      )}
      <IncidentHistory url={`${historyUrl}&incidentsFor=${encodeURIComponent(item.url)}`} />
      {item.samples.length > 0 && (
        <section>
          <h3 className="mb-1 font-medium text-sm">{t("recentChecks")}</h3>
          <ul className="divide-y divide-base-300">
            {item.samples
              .slice(-8)
              .reverse()
              .map((sample) => (
                <li
                  key={sample.at}
                  className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 py-1.5 text-xs"
                >
                  <span className="text-base-content/65">
                    {new Date(sample.at).toLocaleString(locale)}
                  </span>
                  <span className="flex flex-wrap gap-x-2 tabular-nums">
                    <span>{t(STATE_LABELS[sample.state])}</span>
                    {sample.status !== null && <span>HTTP {sample.status}</span>}
                    {sample.latencyMs !== null && (
                      <span>{t("latency", { value: Math.round(sample.latencyMs) })}</span>
                    )}
                  </span>
                </li>
              ))}
          </ul>
        </section>
      )}
    </Modal>
  );
}

function IncidentHistory({ url }: { url: string }) {
  const t = useTranslations("status");
  const common = useTranslations("common");
  const locale = useLocale();
  const { data, error } = useServiceData<{ incidents: UptimeIncident[] }>(url, POLL_MS);
  const format = (at: number) => new Date(at).toLocaleString(locale);

  return (
    <section>
      <h3 className="mb-1 font-medium text-sm">{t("incidentHistory")}</h3>
      {error ? (
        <p className="text-error text-xs" role="alert">
          {common("genericError")}
        </p>
      ) : !data ? (
        <p className="text-base-content/65 text-xs">{t("checking")}</p>
      ) : data.incidents.length === 0 ? (
        <p className="text-base-content/65 text-xs">{t("noIncidents")}</p>
      ) : (
        <ul className="max-h-48 divide-y divide-base-300 overflow-auto">
          {data.incidents.map(({ id, startedAt, recoveredAt, status }) => (
            <li key={id} className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-1.5 text-xs">
              <div>
                <p>{t("incidentStarted", { time: format(startedAt) })}</p>
                <p className={recoveredAt === null ? "text-error" : "text-base-content/65"}>
                  {recoveredAt === null
                    ? t("incidentOngoing")
                    : t("incidentRecovered", { time: format(recoveredAt) })}
                </p>
              </div>
              <span className="text-base-content/65">
                {status === null ? t("requestError") : `HTTP ${status}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The version a service answer carries ("Version" / "version" / "data.version"), if it has one. */
function versionOf(text: unknown): string | null {
  try {
    const parsed = JSON.parse(String(text ?? "")) as Record<string, unknown>;
    const data = parsed?.data as Record<string, unknown> | undefined;
    const candidate = parsed?.version ?? parsed?.Version ?? data?.version;
    if (typeof candidate === "string" && candidate) return candidate;
    if (typeof candidate === "number") return String(candidate);
    return null;
  } catch {
    return null;
  }
}

/** Reads a dot path ("data.temp") out of a parsed JSON value; undefined when it is not there. */
function valueAtPath(value: unknown, path: string): unknown {
  let current: unknown = value;
  for (const key of path.split(".").filter(Boolean)) {
    if (current === null || typeof current !== "object" || !(key in current)) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

type StatusState = "loading" | "ok" | "fail";

/** Mode "service": one service through a connection, with a light. */
function ServiceStatus({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const connectionId =
    typeof config.connectionId === "string" && config.connectionId
      ? config.connectionId
      : undefined;
  const path = typeof config.path === "string" && config.path ? config.path : "/";
  const method = config.method === "HEAD" ? "HEAD" : "GET";
  const expectStatus = typeof config.expectStatus === "number" ? config.expectStatus : 200;
  const label =
    typeof config.label === "string" && config.label ? config.label : t("status.service");

  const request = JSON.stringify({ connectionId, path, method });
  const {
    data,
    error,
    load: check,
  } = useServiceData<{ status?: number; text?: string }>(
    connectionId ? "/api/proxy" : null,
    30_000,
    false,
    request,
  );
  const state: StatusState =
    !connectionId || error
      ? "fail"
      : !data
        ? "loading"
        : data.status === expectStatus
          ? "ok"
          : "fail";
  const version = state === "ok" ? versionOf(data?.text) : null;
  const detail = !connectionId
    ? t("status.noConnection")
    : error || (data?.status ? `HTTP ${data.status}${version ? ` · v${version}` : ""}` : "");

  const color = state === "ok" ? "bg-success" : state === "fail" ? "bg-error" : "bg-warning";
  const caption = useStatusCaption(config, check);

  return (
    <div className="flex h-full flex-col gap-1">
      {caption}
      <div className="flex flex-1 flex-col justify-center gap-2 px-2">
        <div className="flex items-center gap-2">
          <span className={`inline-block h-3 w-3 rounded-full ${color}`} aria-hidden />
          <span className="truncate text-sm font-medium">{label}</span>
        </div>
        <span className="truncate text-base-content/60 text-xs">{detail || "…"}</span>
      </div>
    </div>
  );
}

/** Mode "response": the raw answer of one request. */
function ResponseStatus({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const url = typeof config.url === "string" ? config.url : "";
  const method = config.method === "POST" ? "POST" : "GET";
  const body = typeof config.body === "string" && config.body ? config.body : undefined;
  const connectionId =
    typeof config.connectionId === "string" && config.connectionId
      ? config.connectionId
      : undefined;
  const label = typeof config.label === "string" ? config.label : "";
  const jsonPath = typeof config.jsonPath === "string" ? config.jsonPath.trim() : "";

  const request = JSON.stringify({ url, method, body, connectionId });
  const { data, error, load } = useServiceData<{ text?: string }>(
    url || connectionId ? "/api/proxy" : null,
    0,
    false,
    request,
    undefined,
    method !== "POST",
  );
  let content = data?.text ?? "";
  if (content) {
    try {
      const parsed = JSON.parse(content) as unknown;
      const extracted = jsonPath ? valueAtPath(parsed, jsonPath) : undefined;
      const value = extracted === undefined ? parsed : extracted;
      content =
        value !== null && typeof value === "object"
          ? JSON.stringify(value, null, 2)
          : String(value);
    } catch {
      // Render the raw text when it is not JSON.
    }
  }

  const caption = useStatusCaption(config, load);

  if (error) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <p className="text-error text-sm">{error}</p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-1">
      {caption}
      {label && <span className="truncate text-base-content/60 text-xs">{label}</span>}
      {content ? (
        <pre className="widget-no-drag min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words text-xs">
          {content}
        </pre>
      ) : method === "POST" && !data ? (
        <button type="button" className="btn btn-sm" onClick={() => void load()}>
          {t("common.refresh")}
        </button>
      ) : data ? (
        <p className="m-auto text-base-content/60 text-xs">—</p>
      ) : (
        <div className="min-h-0 flex-1">
          <WidgetSkeleton rows={3} />
        </div>
      )}
    </div>
  );
}
