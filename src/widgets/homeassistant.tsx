"use client";

/**
 * HomeHub — the "Home Assistant" widget: the state of the entities the owner picked.
 *
 * The entity list (the picker in the editor) and the states come from /api/homeassistant, which
 * talks to Home Assistant through the connection: the long-lived token stays on the server.
 */

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Tooltip } from "@/components/tooltip";

interface HaEntity {
  entityId: string;
  name: string;
  state: string;
  unit: string | null;
  domain: string;
}

const POLL_MS = 10_000;

/** A dot that reads at a glance: on — green, off — grey, unavailable — red. */
function stateClass(state: string): string {
  if (state === "unavailable" || state === "unknown") return "bg-error";
  if (state === "on" || state === "home" || state === "open" || state === "playing") {
    return "bg-success";
  }
  if (state === "off" || state === "closed" || state === "idle") return "bg-base-content/30";
  return "bg-primary";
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

  const stateLabel = (state: string) => {
    if (state === "on") return t("homeassistant.on");
    if (state === "off") return t("homeassistant.off");
    if (state === "unavailable" || state === "unknown") return t("homeassistant.unavailable");
    return state;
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
        {entities.map((entity) => (
          <li key={entity.entityId} className="flex items-center gap-2 rounded-field px-1 py-1">
            <span
              className={`inline-block size-2.5 shrink-0 rounded-full ${stateClass(entity.state)}`}
              aria-hidden
            />
            <Tooltip label={entity.entityId} className="min-w-0 flex-1">
              <span className="block truncate text-sm">{entity.name}</span>
            </Tooltip>
            <span className="shrink-0 text-sm tabular-nums">
              {stateLabel(entity.state)}
              {entity.unit ? ` ${entity.unit}` : ""}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
