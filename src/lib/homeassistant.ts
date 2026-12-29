/**
 * HomeHub — the Home Assistant domains the widgets work with, and the service calls allowed.
 *
 * A switch-like entity gets a button that toggles it; a sensor gets a reading; the richer domains
 * (cover, climate, media player, lock, vacuum, …) get their own controls in the widgets. The
 * picker offers only these, so a list of hundreds of automations and updates does not drown the
 * useful ones. The server checks the same allowlist before it calls a service (and the same data
 * keys), so nothing else can be called whatever a widget config says.
 */

import { z } from "zod";

export const haEntityLabelsSchema = z
  .record(
    z
      .string()
      .regex(/^[a-z0-9_]+\.[a-z0-9_]+$/)
      .max(255),
    z.string().max(120),
  )
  .refine((labels) => Object.keys(labels).length <= 200);

export function readHaEntityLabels(value: unknown): Record<string, string> {
  const result = haEntityLabelsSchema.safeParse(value);
  return result.success ? result.data : {};
}

/** Shown as a button that toggles: a press turns the entity on or off (the legacy "switch" behaviour). */
export const HA_SWITCH_DOMAINS = ["switch", "light", "input_boolean", "fan"] as const;

/** Shown as a reading (a number with a unit, on/off, or a tracker state). */
export const HA_SENSOR_DOMAINS = ["sensor", "binary_sensor", "device_tracker"] as const;

/** Domains with their own controls (a toggle, a slider, transport buttons, …). */
export const HA_CONTROL_DOMAINS = [
  "switch",
  "light",
  "input_boolean",
  "fan",
  "valve",
  "siren",
  "humidifier",
  "automation",
  "lock",
  "cover",
  "climate",
  "water_heater",
  "media_player",
  "vacuum",
  "scene",
  "script",
  "button",
  "input_select",
  "select",
  "number",
  "input_number",
] as const;

/** The camera domain: its own widget, with a snapshot through the server (never in the general lists). */
export const HA_CAMERA_DOMAIN = "camera";

/**
 * The services each control domain may be called with. A service outside its domain's list is
 * refused by the server, so a widget can never steer an entity somewhere its own kind cannot go.
 */
export const HA_CONTROL_SERVICES: Record<string, readonly string[]> = {
  switch: ["turn_on", "turn_off", "toggle"],
  light: ["turn_on", "turn_off", "toggle"],
  input_boolean: ["turn_on", "turn_off", "toggle"],
  fan: ["turn_on", "turn_off", "toggle", "set_percentage", "set_preset_mode"],
  valve: ["open", "close", "toggle"],
  siren: ["turn_on", "turn_off", "toggle"],
  humidifier: ["turn_on", "turn_off", "toggle", "set_humidity"],
  automation: ["turn_on", "turn_off", "toggle"],
  lock: ["lock", "unlock"],
  cover: ["open_cover", "close_cover", "stop_cover", "set_cover_position"],
  climate: ["set_temperature", "set_hvac_mode", "set_fan_mode"],
  water_heater: ["set_temperature", "set_operation_mode"],
  media_player: [
    "turn_on",
    "turn_off",
    "media_play",
    "media_pause",
    "media_next_track",
    "media_previous_track",
    "volume_set",
    "volume_mute",
  ],
  vacuum: ["start", "pause", "stop", "return_to_base"],
  scene: ["turn_on"],
  script: ["turn_on"],
  button: ["press"],
  input_select: ["select_option"],
  select: ["select_option"],
  number: ["set_value"],
  input_number: ["set_value"],
};

/** The numeric service data keys (brightness %, cover position, target temperature, …) and their ranges. */
const NUMERIC_DATA_RANGES: Record<string, [number, number]> = {
  brightness: [0, 255],
  brightness_pct: [0, 100],
  percentage: [0, 100],
  position: [0, 100],
  temperature: [-50, 80],
  humidity: [0, 100],
  volume_level: [0, 1],
  value: [-100000, 100000],
};

/** The string service data keys (a select option, an HVAC mode, …). */
const STRING_DATA_KEYS = [
  "option",
  "hvac_mode",
  "operation_mode",
  "preset_mode",
  "fan_speed",
  "fan_mode",
];

/** The boolean service data keys. */
const BOOLEAN_DATA_KEYS = ["is_volume_muted"];

/** Whether the domain has controls in the widgets. */
export function isHaControlDomain(domain: string): boolean {
  return (HA_CONTROL_DOMAINS as readonly string[]).includes(domain);
}

/** Whether this exact service call may be made on this domain. */
export function isHaControlService(domain: string, service: string): boolean {
  return (HA_CONTROL_SERVICES[domain] ?? []).includes(service);
}

/**
 * The service data a widget may send: only the known keys, with the right value types, numeric
 * values clamped to their range. Anything else is dropped, never forwarded to Home Assistant.
 */
export function sanitizeHaServiceData(input: unknown): Record<string, string | number | boolean> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const source = input as Record<string, unknown>;
  const out: Record<string, string | number | boolean> = {};
  for (const [key, [min, max]] of Object.entries(NUMERIC_DATA_RANGES)) {
    const value = source[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      out[key] = Math.min(max, Math.max(min, value));
    }
  }
  for (const key of STRING_DATA_KEYS) {
    const value = source[key];
    if (typeof value === "string" && value.trim()) out[key] = value.trim().slice(0, 120);
  }
  for (const key of BOOLEAN_DATA_KEYS) {
    const value = source[key];
    if (typeof value === "boolean") out[key] = value;
  }
  return out;
}

export function isHaSwitchDomain(domain: string): boolean {
  return (HA_SWITCH_DOMAINS as readonly string[]).includes(domain);
}

export function isHaSensorDomain(domain: string): boolean {
  return (HA_SENSOR_DOMAINS as readonly string[]).includes(domain);
}

/** What the multi-entity pickers list: every control and sensor domain (cameras have their own). */
export const HA_PICKABLE_DOMAINS: string[] = [...HA_CONTROL_DOMAINS, ...HA_SENSOR_DOMAINS];

export function isHaPickableDomain(domain: string): boolean {
  return HA_PICKABLE_DOMAINS.includes(domain);
}

export function isHaCameraDomain(domain: string): boolean {
  return domain === HA_CAMERA_DOMAIN;
}

/** The domain of an entity id ("light.kitchen" → "light"). */
export function entityDomain(entityId: string): string {
  return entityId.split(".")[0] ?? "";
}
