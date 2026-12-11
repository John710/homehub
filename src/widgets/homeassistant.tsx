"use client";

/**
 * HomeHub — the "Home Assistant" widget.
 *
 * Three arrangements of the same entities, as in the container widget:
 *   · single — one entity, shown large: a switch becomes a big button, a sensor a big reading or a
 *     chart of its history;
 *   · list   — the chosen entities as rows, switches with a small button;
 *   · icons  — square tiles in a grid, the name above the state ("on"/"off" for a switch).
 * The states come from /api/homeassistant and are refreshed every ten seconds; the long-lived token
 * stays on the server.
 */

import {
  Activity,
  BatteryMedium,
  Droplets,
  Gauge,
  House,
  Power,
  Sun,
  Thermometer,
  Wind,
  Zap,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Tooltip } from "@/components/tooltip";
import { isHaSwitchDomain } from "@/lib/homeassistant";
import { Sparkline } from "@/widgets/sparkline";

interface HaEntity {
  entityId: string;
  name: string;
  state: string;
  unit: string | null;
  domain: string;
  deviceClass: string | null;
}

const POLL_MS = 10_000;

/** The icon of a reading, by the device class Home Assistant reports. */
function SensorIcon({
  deviceClass,
  className = "size-4 shrink-0 text-base-content/45",
}: {
  deviceClass: string | null;
  className?: string;
}) {
  switch (deviceClass) {
    case "temperature":
      return <Thermometer className={className} />;
    case "humidity":
    case "moisture":
      return <Droplets className={className} />;
    case "battery":
      return <BatteryMedium className={className} />;
    case "power":
    case "energy":
    case "voltage":
    case "current":
      return <Zap className={className} />;
    case "pressure":
      return <Gauge className={className} />;
    case "illuminance":
      return <Sun className={className} />;
    case "carbon_dioxide":
    case "volatile_organic_compounds":
      return <Wind className={className} />;
    default:
      return <Activity className={className} />;
  }
}

function isOn(state: string): boolean {
  return state === "on" || state === "home" || state === "open" || state === "playing";
}

export function HomeAssistantWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";
  const title = typeof config.title === "string" ? config.title : "";
  const showTitle = config.showTitle !== false;
  const mode =
    config.mode === "list" || config.mode === "icons"
      ? (config.mode as "list" | "icons")
      : "single";
  const resources = config.resources === "charts" ? "charts" : "numbers";
  const entityIds = useMemo(
    () =>
      Array.isArray(config.entities)
        ? config.entities.filter((entity): entity is string => typeof entity === "string")
        : [],
    [config.entities],
  );
  const ids = entityIds.join(",");

  const [entities, setEntities] = useState<HaEntity[]>([]);
  const [history, setHistory] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!connectionId || !ids) {
      setEntities([]);
      return;
    }
    try {
      const res = await fetch(
        `/api/homeassistant?connectionId=${encodeURIComponent(connectionId)}&ids=${encodeURIComponent(ids)}`,
      );
      const data = (await res.json()) as { entities?: HaEntity[]; error?: string };
      if (!res.ok) {
        setError(data.error ?? "error");
        return;
      }
      setError(null);
      const byId = new Map((data.entities ?? []).map((entity) => [entity.entityId, entity]));
      setEntities(
        entityIds.map((id) => byId.get(id)).filter((entity): entity is HaEntity => Boolean(entity)),
      );
    } catch {
      setError("error");
    }
  }, [connectionId, ids, entityIds]);

  const single = mode === "single" ? (entities[0] ?? null) : null;
  const charting =
    mode === "single" &&
    resources === "charts" &&
    single !== null &&
    !isHaSwitchDomain(single.domain);

  const loadHistory = useCallback(async () => {
    if (!charting || !connectionId || !single) {
      setHistory([]);
      return;
    }
    try {
      const res = await fetch(
        `/api/homeassistant/history?connectionId=${encodeURIComponent(connectionId)}&entityId=${encodeURIComponent(single.entityId)}`,
      );
      const data = (await res.json()) as { points?: Array<{ value: number }> };
      setHistory(res.ok ? (data.points ?? []).map((point) => point.value) : []);
    } catch {
      setHistory([]);
    }
  }, [charting, connectionId, single]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    void loadHistory();
    const timer = window.setInterval(() => void loadHistory(), 5 * 60_000);
    return () => window.clearInterval(timer);
  }, [loadHistory]);

  async function toggle(entity: HaEntity) {
    setPending(entity.entityId);
    try {
      await fetch("/api/homeassistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ connectionId, entityId: entity.entityId }),
      });
      await load();
    } catch {
      // The next poll shows the real state.
    } finally {
      setPending(null);
    }
  }

  const reading = (entity: HaEntity): string => {
    if (entity.state === "unavailable" || entity.state === "unknown") {
      return t("homeassistant.unavailable");
    }
    if (entity.domain === "binary_sensor") {
      return isOn(entity.state) ? t("homeassistant.on") : t("homeassistant.off");
    }
    return entity.unit ? `${entity.state} ${entity.unit}` : entity.state;
  };

  if (!connectionId || entityIds.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
        {t("homeassistant.empty")}
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
        {t("homeassistant.unreachable")}
      </div>
    );
  }

  /** The caption above the entities, with the mark of Home Assistant (as the familee widget). */
  const caption = showTitle ? (
    <p className="flex shrink-0 items-center gap-1.5 px-1 font-medium text-base-content/60 text-xs uppercase tracking-wide">
      <House className="size-4 shrink-0" aria-hidden="true" />
      <span className="truncate">{title || t("widgetType.homeassistant")}</span>
    </p>
  ) : null;

  // ── One entity, shown large ────────────────────────────────────────────────────────────────
  if (mode === "single") {
    if (!single) {
      return (
        <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
          {t("homeassistant.empty")}
        </div>
      );
    }
    const on = isOn(single.state);
    const unavailable = single.state === "unavailable" || single.state === "unknown";

    if (isHaSwitchDomain(single.domain)) {
      return (
        <div className="flex h-full flex-col gap-1 p-2">
          {caption}
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3">
            <Tooltip label={single.entityId}>
              <span className="max-w-full truncate text-base-content/60 text-sm">
                {single.name}
              </span>
            </Tooltip>
            <button
              type="button"
              className={`btn btn-circle btn-lg ${on ? "btn-success" : "btn-ghost border-base-300"}`}
              disabled={unavailable || pending === single.entityId}
              onClick={() => void toggle(single)}
            >
              <Power className="size-8" />
            </button>
            <span className="font-medium text-sm">
              {unavailable
                ? t("homeassistant.unavailable")
                : on
                  ? t("homeassistant.on")
                  : t("homeassistant.off")}
            </span>
          </div>
        </div>
      );
    }

    return (
      <div className="flex h-full min-h-0 flex-col gap-1 p-2">
        {caption}
        <Tooltip label={single.entityId}>
          <span className="max-w-full shrink-0 truncate text-center text-base-content/60 text-sm">
            {single.name}
          </span>
        </Tooltip>
        {resources === "charts" ? (
          <div className="min-h-0 w-full flex-1">
            <Sparkline
              points={history}
              label=""
              value={reading(single)}
              overlay
              svgClassName="block h-full w-full"
            />
          </div>
        ) : (
          <span className="flex flex-1 items-center justify-center gap-2">
            <SensorIcon deviceClass={single.deviceClass} className="size-8 text-base-content/45" />
            <span className="font-semibold text-3xl tabular-nums">{reading(single)}</span>
          </span>
        )}
      </div>
    );
  }

  // ── Several entities as tiles (as the container widget draws its services) ──────────────────
  if (mode === "icons") {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <div className="hh-links grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(76px,1fr))] content-start gap-1 overflow-auto p-1">
          {entities.map((entity) => {
            const on = isOn(entity.state);
            const unavailable = entity.state === "unavailable" || entity.state === "unknown";
            const isSwitch = isHaSwitchDomain(entity.domain);
            const tileClass =
              "widget-no-drag flex flex-col items-center justify-center gap-1 rounded-field p-1.5 text-center";
            const inner = (
              <>
                <Tooltip label={entity.entityId} className="w-full">
                  <span className="block truncate text-xs">{entity.name}</span>
                </Tooltip>
                {isSwitch ? (
                  <Power
                    className={`size-7 shrink-0 ${on ? "text-success" : "text-base-content/40"}`}
                  />
                ) : (
                  <SensorIcon deviceClass={entity.deviceClass} className="size-7 shrink-0" />
                )}
                <span
                  className={`w-full truncate text-xs ${
                    unavailable
                      ? "text-base-content/50"
                      : isSwitch
                        ? on
                          ? "text-success"
                          : "text-base-content/50"
                        : "font-medium"
                  }`}
                >
                  {isSwitch
                    ? unavailable
                      ? t("homeassistant.unavailable")
                      : on
                        ? t("homeassistant.on")
                        : t("homeassistant.off")
                    : reading(entity)}
                </span>
              </>
            );

            return isSwitch ? (
              <button
                key={entity.entityId}
                type="button"
                className={`${tileClass} hover:bg-base-200`}
                disabled={unavailable || pending === entity.entityId}
                onClick={() => void toggle(entity)}
              >
                {inner}
              </button>
            ) : (
              <div key={entity.entityId} className={tileClass}>
                {inner}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ── Several entities as rows ───────────────────────────────────────────────────────────────
  return (
    <div className="flex h-full flex-col gap-1">
      {caption}
      <ul className="hh-links flex min-h-0 flex-1 flex-col gap-0.5 overflow-auto">
        {entities.map((entity) => {
          const on = isOn(entity.state);
          const unavailable = entity.state === "unavailable" || entity.state === "unknown";

          return (
            <li key={entity.entityId} className="flex items-center gap-2 rounded-field px-1 py-1">
              {isHaSwitchDomain(entity.domain) ? (
                <span
                  className={`inline-block size-2.5 shrink-0 rounded-full ${
                    unavailable ? "bg-error" : on ? "bg-success" : "bg-base-content/30"
                  }`}
                  aria-hidden
                />
              ) : (
                <SensorIcon deviceClass={entity.deviceClass} />
              )}

              <Tooltip label={entity.entityId} className="min-w-0 flex-1">
                <span className="block truncate text-sm">{entity.name}</span>
              </Tooltip>

              {isHaSwitchDomain(entity.domain) ? (
                <button
                  type="button"
                  className={`btn btn-xs shrink-0 ${on ? "btn-success" : "btn-ghost border-base-300"}`}
                  disabled={unavailable || pending === entity.entityId}
                  onClick={() => void toggle(entity)}
                >
                  {on ? t("homeassistant.on") : t("homeassistant.off")}
                </button>
              ) : (
                <span
                  className={`shrink-0 text-sm tabular-nums ${
                    unavailable ? "text-base-content/50" : "font-medium"
                  }`}
                >
                  {reading(entity)}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
