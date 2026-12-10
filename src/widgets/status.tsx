"use client";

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

function stateLabel(state: UptimeState): string {
  if (state === "up") return "Доступно";
  if (state === "warn") return "Требуется вход";
  return "Недоступно";
}

/** "Uptime" widget: a list of addresses with an availability bar from the check history. */
export function StatusWidget({ id }: { config: Record<string, unknown>; id?: string }) {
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

  if (items.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
        {loading ? "Проверка…" : error ? "Ошибка проверки" : "Нет адресов"}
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
                    } · ${new Date(sample.at).toLocaleString()}`}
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
