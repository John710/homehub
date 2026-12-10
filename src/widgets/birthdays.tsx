"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

interface BirthdayItem {
  id: string;
  name: string;
  date: string;
  inDays: number;
  turns: number;
  photoUrl: string | null;
  href?: string;
}

/**
 * Виджет «Дни рождения»: читает JSON-эндпоинт внешнего сервиса (например, familee —
 * `/api/calendar/<token>/birthdays`) через `/api/proxy` и показывает ближайшие дни рождения.
 */
export function BirthdaysWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const url = typeof config.url === "string" ? config.url : "";
  const title = typeof config.title === "string" && config.title ? config.title : undefined;

  const [tree, setTree] = useState("");
  const [items, setItems] = useState<BirthdayItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Относительные ссылки (фото, профиль) указывают на сервис — берём его origin.
  const origin = (() => {
    try {
      return new URL(url).origin;
    } catch {
      return "";
    }
  })();

  const load = useCallback(async () => {
    if (!url) {
      setError(t("birthdays.noUrl"));
      setLoading(false);
      return;
    }
    try {
      const res = await fetch("/api/proxy", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url, method: "GET" }),
      });
      const data = (await res.json()) as { text?: string; message?: string; error?: string };
      if (!res.ok) {
        setError(data.message ?? data.error ?? t("birthdays.error"));
        return;
      }
      const parsed = JSON.parse(String(data.text ?? "{}")) as {
        tree?: string;
        items?: BirthdayItem[];
      };
      setTree(parsed.tree ?? "");
      setItems(Array.isArray(parsed.items) ? parsed.items : []);
      setError(null);
    } catch {
      setError(t("birthdays.error"));
    } finally {
      setLoading(false);
    }
  }, [url, t]);

  useEffect(() => {
    void load();
    // Дни рождения меняются раз в сутки — обновляем нечасто.
    const id = window.setInterval(() => void load(), 6 * 60 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [load]);

  function dayLabel(inDays: number): string {
    if (inDays <= 0) return t("birthdays.today");
    if (inDays === 1) return t("birthdays.tomorrow");
    return t("birthdays.inDays", { count: inDays });
  }

  if (error) {
    return (
      <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
        {error}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
        {loading ? t("common.loading") : t("birthdays.empty")}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-1">
      {(title || tree) && (
        <p className="px-1 font-medium text-base-content/60 text-xs uppercase tracking-wide">
          {title || tree}
        </p>
      )}
      <ul className="hh-links flex flex-1 flex-col gap-0.5 overflow-auto">
        {items.map((item) => {
          const photo = item.photoUrl ? `${origin}${item.photoUrl}` : null;
          const href = item.href ? `${origin}${item.href}` : null;
          const content = (
            <>
              {photo ? (
                // biome-ignore lint/performance/noImgElement: изображение отдаёт внешний сервис
                <img src={photo} alt="" className="size-8 shrink-0 rounded-full object-cover" />
              ) : (
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-base-200 text-xs">
                  {item.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm">{item.name}</span>
                <span className="truncate text-base-content/60 text-xs">
                  {dayLabel(item.inDays)} · {t("birthdays.turns", { count: item.turns })}
                </span>
              </span>
            </>
          );
          return (
            <li key={item.id}>
              {href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="widget-no-drag flex items-center gap-2 rounded-field px-1 py-1 hover:bg-base-200"
                >
                  {content}
                </a>
              ) : (
                <span className="flex items-center gap-2 px-1 py-1">{content}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
