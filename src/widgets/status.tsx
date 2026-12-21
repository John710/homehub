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

import { Activity } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { Tooltip } from "@/components/tooltip";
import type { UptimeHistoryItem, UptimeState } from "@/lib/uptime";
import { useServiceData } from "@/lib/use-service-data";
import { WidgetCaption } from "@/widgets/widget-caption";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

const POLL_MS = 60_000;
/** How many segments we draw in advance: free ones are grey and fill in as checks arrive. */
const SLOTS = 60;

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
  const locale = useLocale();
  const url = id ? `/api/status?widgetId=${encodeURIComponent(id)}` : null;
  const { data, error, load } = useServiceData<{ items: UptimeHistoryItem[] }>(url, POLL_MS);
  const [checkError, setCheckError] = useState<string | null>(null);
  const items = data?.items ?? [];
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
      await load();
    } catch {
      setCheckError(t("common.genericError"));
    }
  }, [id, load, t]);

  const caption = useStatusCaption(config, check);

  const stateLabel = (state: UptimeState) => {
    if (state === "up") return t("status.available");
    if (state === "warn") return t("status.needsSignIn");
    return t("status.unavailable");
  };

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
      <ul className="hh-links flex min-h-0 flex-1 flex-col justify-center gap-2 overflow-auto p-1">
        {items.map((item) => {
          const last = item.samples.length > 0 ? item.samples[item.samples.length - 1] : null;
          const dot = last ? sampleClass(last.state) : "bg-base-content/30";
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
                  <span className="block truncate text-sm">{item.label || item.url}</span>
                </Tooltip>
                {last?.latencyMs != null && (
                  <span className="shrink-0 text-base-content/50 text-xs tabular-nums">
                    {t("status.latency", { value: Math.round(last.latencyMs) })}
                  </span>
                )}
                <span className={`shrink-0 text-xs ${percentClass(item.percent)}`}>
                  {item.percent}%
                </span>
              </div>
              <div className="flex h-9 items-stretch gap-[2px] rounded-md bg-base-200/50 p-1">
                {Array.from({ length: SLOTS }, (_, index) => {
                  // On the left are not-yet-checked slots (grey), on the right the actual checks.
                  const offset = Math.max(0, SLOTS - item.samples.length);
                  const sample = index >= offset ? item.samples[index - offset] : null;
                  if (!sample) {
                    return (
                      <span
                        // biome-ignore lint/suspicious/noArrayIndexKey: empty slots are stable
                        key={`empty-${index}`}
                        className="flex-1 rounded-[2px] bg-base-300/70"
                      />
                    );
                  }
                  return (
                    <Tooltip
                      // biome-ignore lint/suspicious/noArrayIndexKey: the bar's slots are not reordered
                      key={`${sample.at}-${index}`}
                      className="flex-1"
                      label={`${stateLabel(sample.state)}${
                        sample.status ? ` (${sample.status})` : ""
                      } · ${new Date(sample.at).toLocaleString(locale)}`}
                    >
                      <span
                        className={`block h-full w-full rounded-[2px] transition-opacity hover:opacity-70 ${sampleClass(
                          sample.state,
                        )}`}
                      />
                    </Tooltip>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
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
