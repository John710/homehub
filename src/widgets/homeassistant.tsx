"use client";

/**
 * HomeHub — the "Home Assistant" widget.
 *
 * A switch-like entity (light, switch, input_boolean, fan) gets a button that toggles it through
 * /api/homeassistant; a sensor gets a reading with an icon for its device class. The states are
 * refreshed every ten seconds; the long-lived token stays on the server.
 */

import {
  Activity,
  BatteryMedium,
  Droplets,
  Gauge,
  Sun,
  Thermometer,
  Wind,
  Zap,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Tooltip } from "@/components/tooltip";
import { isHaSensorDomain, isHaSwitchDomain } from "@/lib/homeassistant";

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
function SensorIcon({ deviceClass }: { deviceClass: string | null }) {
  const className = "size-4 shrink-0 text-base-content/45";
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

function isOff(state: string): boolean {
  return state === "off" || state === "closed" || state === "idle";
}

export function HomeAssistantWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";
  const title = typeof config.title === "string" ? config.title : "";
  const entityIds = useMemo(
    () =>
      Array.isArray(config.entities)
        ? config.entities.filter((entity): entity is string => typeof entity === "string")
        : [],
    [config.entities],
  );
  const ids = entityIds.join(",");

  const [entities, setEntities] = useState<HaEntity[]>([]);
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

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [load]);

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

  return (
    <div className="flex h-full flex-col gap-1">
      {title && (
        <span className="truncate px-1 font-medium text-base-content/60 text-xs uppercase tracking-wide">
          {title}
        </span>
      )}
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
                    unavailable
                      ? "text-base-content/50"
                      : isHaSensorDomain(entity.domain)
                        ? "font-medium"
                        : ""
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
