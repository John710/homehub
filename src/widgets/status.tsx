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

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Tooltip } from "@/components/tooltip";
import type { UptimeHistoryItem, UptimeState } from "@/lib/uptime";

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
  return <ChecksStatus id={id} />;
}

/** Mode "checks": a list of addresses with an availability bar from the check history. */
function ChecksStatus({ id }: { id?: string }) {
  const t = useTranslations();
  const locale = useLocale();
  const [items, setItems] = useState<UptimeHistoryItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const check = useCallback(async () => {
    if (!id) {
      setError("no-id");
      setLoading(false);
      return;
    }
    try {
      const res = await fetch("/api/status", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ widgetId: id }),
      });
      const data = (await res.json()) as { items?: UptimeHistoryItem[]; error?: string };
      if (!res.ok) {
        setError(data.error ?? "error");
        return;
      }
      setItems(data.items ?? []);
      setError(null);
    } catch {
      setError("error");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void check();
    const timer = window.setInterval(() => void check(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [check]);

  const stateLabel = (state: UptimeState) => {
    if (state === "up") return t("status.available");
    if (state === "warn") return t("status.needsSignIn");
    return t("status.unavailable");
  };

  if (items.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
        {loading ? t("status.checking") : error ? t("status.checkError") : t("status.noAddresses")}
      </div>
    );
  }

  return (
    <ul className="hh-links flex h-full flex-col justify-center gap-2 p-1">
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
              <Tooltip label={item.url} className="min-w-0 flex-1">
                <span className="block truncate text-sm">{item.label || item.url}</span>
              </Tooltip>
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
  );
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

  const [state, setState] = useState<StatusState>(connectionId ? "loading" : "fail");
  const [detail, setDetail] = useState(connectionId ? "" : t("status.noConnection"));

  const check = useCallback(async () => {
    if (!connectionId) {
      setState("fail");
      setDetail(t("status.noConnection"));
      return;
    }
    setState("loading");
    try {
      const res = await fetch("/api/proxy", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ connectionId, path, method }),
      });
      const data = await res.json();
      if (res.ok && data.status === expectStatus) {
        setState("ok");
        setDetail(`HTTP ${data.status}`);
      } else {
        setState("fail");
        setDetail(data.status ? `HTTP ${data.status}` : String(data.message ?? ""));
      }
    } catch {
      setState("fail");
      setDetail("");
    }
  }, [connectionId, path, method, expectStatus, t]);

  useEffect(() => {
    void check();
    const id = window.setInterval(() => void check(), 30_000);
    return () => window.clearInterval(id);
  }, [check]);

  const color = state === "ok" ? "bg-success" : state === "fail" ? "bg-error" : "bg-warning";

  return (
    <div className="flex h-full flex-col justify-center gap-2 px-2">
      <div className="flex items-center gap-2">
        <span className={`inline-block h-3 w-3 rounded-full ${color}`} aria-hidden />
        <span className="truncate text-sm font-medium">{label}</span>
      </div>
      <span className="truncate text-base-content/60 text-xs">{detail || "…"}</span>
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

  const [content, setContent] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/proxy", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url, method, body, connectionId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(String(data.message ?? data.error ?? t("status.requestError")));
        return;
      }
      const text = String(data.text ?? "");
      try {
        setContent(JSON.stringify(JSON.parse(text), null, 2));
      } catch {
        setContent(text);
      }
    } catch {
      setError(t("status.requestError"));
    }
  }, [url, method, body, connectionId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return <p className="text-error text-sm">{error}</p>;
  }

  return (
    <div className="flex h-full flex-col gap-1">
      {label && <span className="truncate text-base-content/60 text-xs">{label}</span>}
      <pre className="widget-no-drag h-full overflow-auto whitespace-pre-wrap break-words text-xs">
        {content || "…"}
      </pre>
    </div>
  );
}
