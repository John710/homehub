"use client";

import { HeartPulse } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { readProxyJson, useServiceData } from "@/lib/use-service-data";
import { WidgetCaption, WidgetFreshness } from "@/widgets/widget-caption";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

interface FitAppSummary {
  date: string;
  nutrition: { kcal: number; kcal_target: number | null; evaluated: boolean };
  water: { ml: number; target_ml: number | null };
  weight: { latest_kg: number | null };
  workout: { planned: { name: string } | null; completed_today: number };
}

export function FitAppWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const format = useFormatter();
  const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";
  const body = JSON.stringify({ connectionId, path: "/api/v1/integrations/summary" });
  const { data, error, load } = useServiceData<FitAppSummary>(
    connectionId ? "/api/proxy" : null,
    300_000,
    false,
    body,
    readProxyJson,
  );
  const title =
    typeof config.title === "string" && config.title.trim() ? config.title : t("widgetType.fitapp");
  if (!connectionId || (error && !data)) {
    return (
      <p className="p-3 text-sm text-base-content/65">
        {t(connectionId ? "fitapp.unreachable" : "fitapp.noConnection")}
      </p>
    );
  }
  if (!data) return <WidgetSkeleton />;
  const progress = (value: number, target: number | null) =>
    target === null ? format.number(value) : t("fitapp.progress", { value, target });
  const values = {
    calories: data.nutrition.evaluated
      ? progress(data.nutrition.kcal, data.nutrition.kcal_target)
      : "—",
    water: progress(data.water.ml, data.water.target_ml),
    weight: data.weight.latest_kg === null ? "—" : format.number(data.weight.latest_kg),
    workout:
      data.workout.planned?.name ??
      (data.workout.completed_today
        ? t("fitapp.completed", { count: data.workout.completed_today })
        : "—"),
  };
  return (
    <div className="flex h-full flex-col gap-2 overflow-auto p-2">
      <WidgetCaption
        icon={<HeartPulse className="size-4 text-primary" aria-hidden />}
        title={title}
        showTitle={config.showTitle !== false}
        onRefresh={load}
      />
      <WidgetFreshness stale={Boolean(error)} />
      <dl className="grid grid-cols-2 gap-2">
        {Object.entries(values).map(([key, value]) => (
          <div key={key} className="min-w-0 rounded bg-base-200 p-2">
            <dt className="text-xs text-base-content/60">{t(`fitapp.${key}`)}</dt>
            <dd className="break-words font-medium text-sm">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
