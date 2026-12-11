"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { matchServiceIcon } from "@/lib/service-icons";
import { type BirthdayItem, BirthdayList } from "@/widgets/birthday-list";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

/**
 * "familee" widget — a familee data container through a connection (API key).
 * For now it shows upcoming birthdays; later other things can be added here (photos, events).
 */
export function FamileeWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";
  const title =
    typeof config.title === "string" && config.title ? config.title : t("widgetType.familee");
  const showTitle = config.showTitle !== false;
  const days = typeof config.days === "number" ? config.days : 14;

  const [items, setItems] = useState<BirthdayItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!connectionId) {
      setError(t("familee.noConnection"));
      setLoading(false);
      return;
    }
    try {
      const res = await fetch("/api/proxy", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          connectionId,
          path: `/api/integrations/birthdays?days=${days}`,
          method: "GET",
        }),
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
      const parsed = JSON.parse(String(data.text ?? "{}")) as { items?: BirthdayItem[] };
      if (!Array.isArray(parsed.items)) {
        setError(t("birthdays.error"));
        return;
      }
      setItems(parsed.items);
      setError(null);
    } catch {
      setError(t("birthdays.error"));
    } finally {
      setLoading(false);
    }
  }, [connectionId, days, t]);

  useEffect(() => {
    void load();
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
    if (loading) return <WidgetSkeleton rows={3} />;
    return (
      <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
        {t("birthdays.empty")}
      </div>
    );
  }

  return (
    <BirthdayList
      items={items}
      title={title}
      showTitle={showTitle}
      icon={matchServiceIcon("familee")}
      onRefresh={load}
    />
  );
}
