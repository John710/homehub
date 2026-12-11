"use client";

/**
 * HomeHub — the "Weather" widget.
 *
 * The source is chosen in the settings: Open-Meteo (a city, no key) or a Home Assistant weather
 * entity. /api/weather normalizes both, so this draws one picture either way: the current reading,
 * a few details, the next hours and the week ahead. Temperatures display in the chosen unit.
 */

import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  Sun,
  Wind,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Tooltip } from "@/components/tooltip";
import { WEATHER_CONDITION_KEYS, type WeatherCondition, type WeatherNow } from "@/lib/weather";
import { WidgetCaption } from "@/widgets/widget-caption";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

const POLL_MS = 10 * 60_000;

function ConditionIcon({
  condition,
  className,
}: {
  condition: WeatherCondition;
  className: string;
}) {
  switch (condition) {
    case "clear":
      return <Sun className={className} />;
    case "partly":
      return <CloudSun className={className} />;
    case "cloudy":
      return <Cloud className={className} />;
    case "fog":
      return <CloudFog className={className} />;
    case "drizzle":
      return <CloudDrizzle className={className} />;
    case "rain":
      return <CloudRain className={className} />;
    case "snow":
      return <CloudSnow className={className} />;
    case "thunder":
      return <CloudLightning className={className} />;
    case "wind":
      return <Wind className={className} />;
    default:
      return <CloudSun className={className} />;
  }
}

export function WeatherWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const source = config.source === "homeassistant" ? "homeassistant" : "openmeteo";
  const view = config.view === "small" ? "small" : "large";
  const unit = config.unit === "f" ? "f" : "c";
  const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";
  const entityId = typeof config.entityId === "string" ? config.entityId : "";
  const place = typeof config.place === "string" ? config.place : "";
  const latitude = typeof config.latitude === "number" ? config.latitude : null;
  const longitude = typeof config.longitude === "number" ? config.longitude : null;
  const title = typeof config.title === "string" ? config.title : "";
  const showTitle = config.showTitle !== false;

  const [data, setData] = useState<WeatherNow | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ready =
    source === "homeassistant"
      ? Boolean(connectionId && entityId)
      : latitude !== null && longitude !== null;

  const load = useCallback(async () => {
    if (!ready) {
      setData(null);
      return;
    }
    const query =
      source === "homeassistant"
        ? `source=homeassistant&connectionId=${encodeURIComponent(connectionId)}&entityId=${encodeURIComponent(entityId)}`
        : `source=openmeteo&lat=${latitude}&lon=${longitude}&place=${encodeURIComponent(place)}`;
    try {
      const res = await fetch(`/api/weather?${query}`);
      const answer = (await res.json()) as WeatherNow & { error?: string };
      if (!res.ok) {
        setError(answer.error ?? "error");
        return;
      }
      setError(null);
      setData(answer);
    } catch {
      setError("error");
    }
  }, [ready, source, connectionId, entityId, latitude, longitude, place]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  /** "21°" in the chosen unit, or "—" when the source does not say. */
  const temperature = (value: number | null): string =>
    value === null ? "—" : `${Math.round(unit === "f" ? (value * 9) / 5 + 32 : value)}°`;
  const windSpeed = (value: number): string =>
    unit === "f" ? String(Math.round(value * 0.621371)) : String(Math.round(value));

  const captionFor = (condition: WeatherCondition) => (
    <WidgetCaption
      icon={<ConditionIcon condition={condition} className="size-4" />}
      title={title || t("widgetType.weather")}
      showTitle={showTitle}
      onRefresh={load}
    />
  );

  if (!ready) {
    return (
      <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
        {source === "homeassistant" ? t("weather.noEntity") : t("weather.noPlace")}
      </div>
    );
  }

  if (!data) {
    if (error) {
      return (
        <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
          {t("weather.error")}
        </div>
      );
    }
    return (
      <div className="flex h-full flex-col gap-1 rounded-box bg-gradient-to-br from-primary/10 via-base-200/40 to-transparent p-3">
        {captionFor("unknown")}
        <div className="min-h-0 flex-1">
          <WidgetSkeleton rows={3} />
        </div>
      </div>
    );
  }

  const weekday = (date: string) => {
    const parsed = new Date(`${date}T12:00:00`);
    return Number.isNaN(parsed.getTime())
      ? ""
      : parsed.toLocaleDateString(locale, { weekday: "short" });
  };
  const hourLabel = (time: string) => {
    const parsed = new Date(time);
    return Number.isNaN(parsed.getTime())
      ? time.slice(11, 16)
      : parsed.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  };

  // ── The small card: today only ──────────────────────────────────────────────────────────────
  if (view === "small") {
    return (
      <div className="flex h-full flex-col gap-1 rounded-box bg-gradient-to-br from-primary/10 via-base-200/40 to-transparent p-2">
        {captionFor(data.condition)}
        <div className="flex flex-1 items-center justify-center gap-3">
          <ConditionIcon condition={data.condition} className="size-10 shrink-0 text-primary" />
          <div className="flex min-w-0 flex-col">
            <span className="font-semibold text-2xl tabular-nums leading-none">
              {temperature(data.temperature)}
            </span>
            <Tooltip label={data.place ?? ""}>
              <span className="truncate text-base-content/60 text-xs">
                {t(WEATHER_CONDITION_KEYS[data.condition])}
              </span>
            </Tooltip>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-2 overflow-auto rounded-box bg-gradient-to-br from-primary/10 via-base-200/40 to-transparent p-3">
      {captionFor(data.condition)}

      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          {data.place && (
            <span className="truncate text-base-content/60 text-xs">{data.place}</span>
          )}
          <span className="font-semibold text-3xl tabular-nums leading-none">
            {temperature(data.temperature)}
          </span>
          <span className="truncate text-sm">{t(WEATHER_CONDITION_KEYS[data.condition])}</span>
          {data.apparent !== null && (
            <span className="truncate text-base-content/50 text-xs">
              {t("weather.feelsLike", { value: temperature(data.apparent) })}
            </span>
          )}
        </div>
        <ConditionIcon condition={data.condition} className="size-14 shrink-0 text-primary" />
      </div>

      {(data.wind !== null || data.humidity !== null || data.precipitation !== null) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base-content/70 text-xs">
          {data.wind !== null && (
            <span className="flex items-center gap-1">
              <Wind className="size-3.5" />
              {windSpeed(data.wind)} {unit === "f" ? t("weather.mph") : t("weather.kmh")}
            </span>
          )}
          {data.humidity !== null && (
            <span className="flex items-center gap-1">
              <Droplets className="size-3.5" />
              {Math.round(data.humidity)}%
            </span>
          )}
          {data.precipitation !== null && data.precipitation > 0 && (
            <span>
              {data.precipitation} {t("weather.mm")}
            </span>
          )}
        </div>
      )}

      {data.hourly && data.hourly.length > 1 && (
        <div className="flex gap-1 overflow-x-auto pb-0.5">
          {data.hourly.map((hour) => (
            <div
              key={hour.time}
              className="flex min-w-12 flex-col items-center gap-0.5 rounded-field bg-base-100/50 px-1 py-1"
            >
              <span className="text-[10px] text-base-content/50 tabular-nums">
                {hourLabel(hour.time)}
              </span>
              <ConditionIcon condition={hour.condition} className="size-4 text-base-content/70" />
              <span className="text-xs tabular-nums">{temperature(hour.temperature)}</span>
              {hour.precipProbability !== null && hour.precipProbability > 0 && (
                <span className="flex items-center gap-0.5 text-[10px] text-info tabular-nums">
                  <Droplets className="size-2.5" />
                  {Math.round(hour.precipProbability)}%
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {data.forecast.length > 1 && (
        <div className="mt-auto flex gap-1 overflow-x-auto pb-0.5">
          {data.forecast.slice(1).map((day) => (
            <div
              key={day.date}
              className="flex min-w-12 flex-1 flex-col items-center gap-0.5 rounded-field bg-base-100/50 px-1 py-1"
            >
              <span className="text-[10px] text-base-content/50 uppercase">
                {weekday(day.date)}
              </span>
              <ConditionIcon condition={day.condition} className="size-5 text-base-content/70" />
              <span className="text-xs tabular-nums">
                {temperature(day.max)}{" "}
                <span className="text-base-content/50">{temperature(day.min)}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
