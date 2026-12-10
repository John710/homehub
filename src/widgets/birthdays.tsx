"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { type BirthdayItem, BirthdayList } from "@/widgets/birthday-list";

/**
 * "Birthdays" widget: reads the external service's JSON endpoint (for example familee —
 * `/api/calendar/<token>/birthdays`) through `/api/proxy` and shows upcoming birthdays.
 */
export function BirthdaysWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const url = typeof config.url === "string" ? config.url : "";
  const days = typeof config.days === "number" ? config.days : 14;
  const title = typeof config.title === "string" && config.title ? config.title : undefined;
  // Add the window as a query parameter unless the URL already carries one.
  const requestUrl =
    url && !/[?&]days=/.test(url) ? `${url}${url.includes("?") ? "&" : "?"}days=${days}` : url;

  const [tree, setTree] = useState("");
  const [items, setItems] = useState<BirthdayItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Relative links (photo, profile) point to the service — we take its origin.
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
        body: JSON.stringify({ url: requestUrl, method: "GET" }),
      });
      const data = (await res.json()) as {
        status?: number;
        text?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.message ?? data.error ?? t("birthdays.error"));
        return;
      }
      // The proxy always answers 200; a non-2xx upstream (for example an auth proxy) is an error.
      const upstream = typeof data.status === "number" ? data.status : 200;
      if (upstream >= 400) {
        setError(`${t("birthdays.error")} (HTTP ${upstream})`);
        return;
      }
      const parsed = JSON.parse(String(data.text ?? "{}")) as {
        tree?: string;
        items?: BirthdayItem[];
      };
      if (!Array.isArray(parsed.items)) {
        setError(t("birthdays.error"));
        return;
      }
      setTree(parsed.tree ?? "");
      setItems(parsed.items);
      setError(null);
    } catch {
      setError(t("birthdays.error"));
    } finally {
      setLoading(false);
    }
  }, [url, requestUrl, t]);

  useEffect(() => {
    void load();
    // Birthdays change once a day — we refresh infrequently.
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
