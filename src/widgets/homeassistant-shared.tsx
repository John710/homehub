"use client";

/**
 * HomeHub — the shared pieces of the Home Assistant widgets.
 *
 * The state hook and the service call live here, so the standalone widgets (switch, sensor, list,
 * tiles, camera) all talk to Home Assistant the same way: states from
 * /api/homeassistant every ten seconds, controls through its allowlisted service calls, and the
 * long-lived token never leaves the server.
 */

import {
  Activity,
  BatteryMedium,
  Blinds,
  Bot,
  Camera,
  Droplet,
  Droplets,
  Fan,
  Gauge,
  Hash,
  House,
  Lightbulb,
  ListChecks,
  Lock,
  LockOpen,
  MapPin,
  MousePointerClick,
  Music,
  Power,
  ScrollText,
  Siren,
  Sparkles,
  Sun,
  Thermometer,
  Wind,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useServiceData } from "@/lib/use-service-data";
import { WidgetCaption } from "@/widgets/widget-caption";

export interface HaEntity {
  entityId: string;
  name: string;
  state: string;
  unit: string | null;
  domain: string;
  deviceClass: string | null;
  /** The whitelisted attributes /api/homeassistant sends (brightness, position, temperatures, …). */
  attributes: Record<string, unknown>;
}

const POLL_MS = 10_000;

/** The states of the given entities, refreshed every ten seconds. `ids` is the joined id list. */
export function useHaEntities(connectionId: string, ids: string, labels?: Record<string, string>) {
  const url =
    connectionId && ids
      ? `/api/homeassistant?connectionId=${encodeURIComponent(connectionId)}&ids=${encodeURIComponent(ids)}`
      : null;
  const { data, error, load } = useServiceData<{ entities?: HaEntity[] }>(url, POLL_MS);
  const byId = new Map((data?.entities ?? []).map((entity) => [entity.entityId, entity]));
  const entities = ids
    .split(",")
    .map((id) => byId.get(id))
    .filter((entity): entity is HaEntity => Boolean(entity))
    .map((entity) => {
      const label = labels?.[entity.entityId]?.trim();
      return label ? { ...entity, name: label } : entity;
    });
  return { entities, error, loading: Boolean(url && !data && !error), load };
}

/** Domains whose press toggles: the small button in a row, the tile press, the big button. */
const TOGGLE_DOMAINS = [
  "switch",
  "light",
  "input_boolean",
  "fan",
  "valve",
  "siren",
  "humidifier",
  "automation",
];

/** Domains that only fire: a press runs them, there is no state to toggle back. */
const ACTIVATE_DOMAINS = ["scene", "script", "button"];

export function isToggleDomain(domain: string): boolean {
  return TOGGLE_DOMAINS.includes(domain);
}

export function isActivateDomain(domain: string): boolean {
  return ACTIVATE_DOMAINS.includes(domain);
}

/** The service that fires an activate domain. */
export function activateService(domain: string): string {
  return domain === "button" ? "press" : "turn_on";
}

/** What a press on the tile does, per domain — or null when the tile is only a reading. */
export function haPressService(entity: HaEntity): string | null {
  if (isToggleDomain(entity.domain)) return "toggle";
  if (isActivateDomain(entity.domain)) return activateService(entity.domain);
  switch (entity.domain) {
    case "cover":
      return boolAttr(entity, "is_closed") === false || entity.state === "open"
        ? "close_cover"
        : "open_cover";
    case "lock":
      return entity.state === "locked" ? "unlock" : "lock";
    case "media_player":
      return entity.state === "playing" ? "media_pause" : "media_play";
    default:
      return null;
  }
}

/** One allowlisted service call on an entity ("media_play", "set_temperature" with data, …). */
export async function callHaService(
  connectionId: string,
  entityId: string,
  service?: string,
  data?: Record<string, string | number | boolean>,
): Promise<void> {
  const res = await fetch("/api/homeassistant", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      connectionId,
      entityId,
      ...(service ? { service } : {}),
      ...(data ? { data } : {}),
    }),
  });
  if (!res.ok) {
    const answer = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(answer.message ?? "error");
  }
}

export function isOnState(state: string): boolean {
  return state === "on" || state === "home" || state === "open" || state === "playing";
}

export function isUnavailable(entity: HaEntity): boolean {
  return entity.state === "unavailable" || entity.state === "unknown";
}

/** A numeric attribute, or null when the entity does not carry it (or it is not a number). */
export function numAttr(entity: HaEntity, key: string): number | null {
  const value = entity.attributes[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** A string attribute, or null. */
export function strAttr(entity: HaEntity, key: string): string | null {
  const value = entity.attributes[key];
  return typeof value === "string" && value ? value : null;
}

/** A boolean attribute, or null when absent. */
export function boolAttr(entity: HaEntity, key: string): boolean | null {
  const value = entity.attributes[key];
  return typeof value === "boolean" ? value : null;
}

/** A string-list attribute (mode and option lists), or an empty list. */
export function strListAttr(entity: HaEntity, key: string): string[] {
  const value = entity.attributes[key];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

/** The icon of a reading, by the device class Home Assistant reports. */
export function SensorIcon({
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

/** The icon of an entity, by its domain. */
export function DomainIcon({
  entity,
  className = "size-4 shrink-0",
}: {
  entity: HaEntity;
  className?: string;
}) {
  switch (entity.domain) {
    case "light":
      return <Lightbulb className={className} />;
    case "fan":
      return <Fan className={className} />;
    case "cover":
      return <Blinds className={className} />;
    case "climate":
    case "water_heater":
      return <Thermometer className={className} />;
    case "media_player":
      return <Music className={className} />;
    case "lock":
      return entity.state === "locked" ? (
        <Lock className={className} />
      ) : (
        <LockOpen className={className} />
      );
    case "valve":
      return <Droplet className={className} />;
    case "humidifier":
      return <Droplets className={className} />;
    case "vacuum":
      return <Bot className={className} />;
    case "siren":
      return <Siren className={className} />;
    case "scene":
      return <Sparkles className={className} />;
    case "script":
      return <ScrollText className={className} />;
    case "button":
      return <MousePointerClick className={className} />;
    case "input_select":
    case "select":
      return <ListChecks className={className} />;
    case "number":
    case "input_number":
      return <Hash className={className} />;
    case "camera":
      return <Camera className={className} />;
    case "device_tracker":
      return <MapPin className={className} />;
    case "sensor":
    case "binary_sensor":
      return <SensorIcon deviceClass={entity.deviceClass} className={className} />;
    default:
      return <Power className={className} />;
  }
}

/** The caption above the entities, with the mark of Home Assistant (as the familee widget). */
export function HaCaption({
  title,
  showTitle = true,
  onRefresh,
}: {
  title: string;
  showTitle?: boolean;
  onRefresh?: () => Promise<void> | void;
}) {
  return (
    <WidgetCaption
      title={title}
      showTitle={showTitle}
      onRefresh={onRefresh}
      icon={<House className="size-4 shrink-0" aria-hidden />}
    />
  );
}

/**
 * A slider that commits when the owner lets go (pointer up or blur), not on every pixel of the
 * drag — and is not fought by the ten-second poll while it is being dragged.
 */
export function HaSlider({
  label,
  value,
  min,
  max,
  step = 1,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onCommit: (value: number) => void;
}) {
  const [local, setLocal] = useState(value);
  const [active, setActive] = useState(false);
  useEffect(() => {
    if (!active) setLocal(value);
  }, [value, active]);

  const commit = () => {
    setActive(false);
    if (local !== value) onCommit(local);
  };

  return (
    <input
      type="range"
      aria-label={label}
      className="range range-primary range-sm w-full"
      min={min}
      max={max}
      step={step}
      value={local}
      onFocus={() => setActive(true)}
      onBlur={commit}
      onPointerDown={() => setActive(true)}
      onPointerUp={commit}
      onChange={(event) => setLocal(Number(event.target.value))}
    />
  );
}

/** A bare mini-chart for a list row: just the line, scaled to its own data. */
export function MiniSpark({
  points,
  className = "h-6 w-20 shrink-0 text-primary",
}: {
  points: number[];
  className?: string;
}) {
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const lo = max === min ? min - 1 : min;
  const hi = max === min ? max + 1 : max;
  const line = points
    .map(
      (point, index) =>
        `${((index / (points.length - 1)) * 100).toFixed(1)},${(28 - ((point - lo) / (hi - lo)) * 26).toFixed(1)}`,
    )
    .join(" ");
  return (
    <svg viewBox="0 0 100 30" className={className} preserveAspectRatio="none" aria-hidden="true">
      <polyline
        points={line}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
