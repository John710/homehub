"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { type BirthdayItem, BirthdayList } from "@/widgets/birthday-list";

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

  return <BirthdayList items={items} title={title || tree} origin={origin} />;
}
