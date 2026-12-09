"use client";

import { useCallback, useEffect, useState } from "react";
import type { UptimeHistoryItem } from "@/lib/uptime";

const POLL_MS = 60_000;

function percentClass(percent: number): string {
  if (percent >= 99) return "text-success";
  if (percent >= 90) return "text-warning";
  return "text-error";
}

/** Виджет «Аптайм»: список адресов со шкалой доступности из истории проверок. */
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
        const current = item.samples.length > 0 ? item.samples[item.samples.length - 1].ok : null;
        const dot = current === null ? "bg-base-content/30" : current ? "bg-success" : "bg-error";
        return (
          <li key={item.url} className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <span
                className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${dot}`}
                aria-hidden
              />
              <span className="min-w-0 flex-1 truncate text-sm" title={item.url}>
                {item.label || item.url}
              </span>
              <span className={`shrink-0 text-xs ${percentClass(item.percent)}`}>
                {item.percent}%
              </span>
            </div>
            <div className="flex h-9 items-stretch gap-[2px] rounded-md bg-base-200/50 p-1">
              {item.samples.length === 0 ? (
                <span className="flex-1 rounded-[2px] bg-base-300" />
              ) : (
                item.samples.map((sample, index) => (
                  <span
                    // biome-ignore lint/suspicious/noArrayIndexKey: сегменты шкалы не переупорядочиваются
                    key={`${sample.at}-${index}`}
                    className={`min-w-[2px] flex-1 rounded-[2px] transition-opacity hover:opacity-70 ${
                      sample.ok ? "bg-success" : "bg-error"
                    }`}
                    title={`${sample.ok ? "Доступно" : "Недоступно"} · ${new Date(
                      sample.at,
                    ).toLocaleString()}`}
                  />
                ))
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
