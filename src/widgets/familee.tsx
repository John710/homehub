"use client";

import { useTranslations } from "next-intl";
import { matchServiceIcon } from "@/lib/service-icons";
import { readProxyJson, useServiceData } from "@/lib/use-service-data";
import { type BirthdayItem, BirthdayList } from "@/widgets/birthday-list";
import { WidgetCaption } from "@/widgets/widget-caption";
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

  const request = JSON.stringify({
    connectionId,
    path: `/api/integrations/birthdays?days=${days}`,
    method: "GET",
  });
  const result = useServiceData<{ items?: BirthdayItem[] }>(
    connectionId ? "/api/proxy" : null,
    30 * 60_000,
    false,
    request,
    readProxyJson,
  );
  const items = Array.isArray(result.data?.items) ? result.data.items : [];
  const error = !connectionId
    ? t("familee.noConnection")
    : result.error
      ? t("birthdays.error")
      : null;
  const loading = Boolean(connectionId && !result.data && !error);
  const icon = matchServiceIcon("familee");
  const caption = (
    <WidgetCaption
      title={title}
      showTitle={showTitle}
      onRefresh={connectionId ? result.load : undefined}
      icon={icon ? <img src={icon} alt="" className="size-4" /> : null}
    />
  );

  if (items.length === 0) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        {loading ? (
          <WidgetSkeleton rows={3} />
        ) : (
          <p className="m-auto text-center text-base-content/60 text-sm">
            {error || t("birthdays.empty")}
          </p>
        )}
      </div>
    );
  }

  return (
    <BirthdayList
      items={items}
      title={title}
      showTitle={showTitle}
      icon={matchServiceIcon("familee")}
      onRefresh={result.load}
      stale={Boolean(error)}
    />
  );
}
