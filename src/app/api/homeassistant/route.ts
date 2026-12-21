import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { connectionCacheKey } from "@/lib/connection-cache-key";
import { connectionJson } from "@/lib/connection-http";
import {
  entityDomain,
  isHaControlService,
  isHaSwitchDomain,
  sanitizeHaServiceData,
} from "@/lib/homeassistant";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";

/**
 * /api/homeassistant — Home Assistant through a connection.
 *
 * GET  ?connectionId=<id>&ids=<a,b> — the state of the entities, with the attributes the widgets
 *      control by (brightness, cover position, target temperature, volume, …). Without `ids` the
 *      whole catalogue goes out, which is what the widget editor needs to offer every device; the
 *      widget itself asks only for the entities it shows.
 * POST { connectionId, entityId, service?, data? } — calls a service on one entity. Without
 *      `service` it toggles a switch-like entity (the older widgets). The service and its data
 *      are checked against the allowlist in lib/homeassistant.ts before anything is called.
 *
 * The long-lived token stays in the connection: the browser never sees it.
 */

/** The provider id of the Home Assistant connections (see lib/infra.ts). */
export const HA_PROVIDER_ID = "homeassistant";

/** The most entities one answer may carry, so a huge installation cannot flood the editor. */
const MAX_ENTITIES = 2000;

/** An entity id: a domain, a dot, an object id. */
const ENTITY_ID = /^[a-z_]+\.[a-z0-9_]+$/;

/**
 * The attributes the widgets read, whitelisted so a catalogue answer stays small: the level of a
 * light or fan, a cover's position, a climate's temperatures and modes, a media player's volume
 * and track, a select's options, a number's bounds — and the rest of the controls' state.
 */
const ATTRIBUTE_KEYS = [
  "brightness",
  "percentage",
  "percentage_step",
  "preset_mode",
  "preset_modes",
  "current_position",
  "is_closed",
  "opening",
  "closing",
  "current_temperature",
  "temperature",
  "min_temp",
  "max_temp",
  "target_temperature_step",
  "hvac_mode",
  "hvac_modes",
  "hvac_action",
  "fan_mode",
  "fan_modes",
  "operation_mode",
  "operation_list",
  "current_humidity",
  "humidity",
  "volume_level",
  "is_volume_muted",
  "media_title",
  "media_artist",
  "options",
  "current_option",
  "min",
  "max",
  "step",
  "value",
  "status",
  "battery_level",
  "fan_speed",
] as const;

interface RawState {
  entity_id?: string;
  state?: string;
  attributes?: Record<string, unknown> & {
    friendly_name?: string;
    unit_of_measurement?: string;
    device_class?: string;
  };
}

export interface HaEntity {
  entityId: string;
  name: string;
  state: string;
  unit: string | null;
  domain: string;
  deviceClass: string | null;
  /** The whitelisted attributes above — what the controls read. */
  attributes: Record<string, unknown>;
}

function normalize(raw: RawState): HaEntity | null {
  const entityId = typeof raw.entity_id === "string" ? raw.entity_id : "";
  if (!entityId) return null;
  const unit = raw.attributes?.unit_of_measurement;
  const deviceClass = raw.attributes?.device_class;
  const attributes: Record<string, unknown> = {};
  for (const key of ATTRIBUTE_KEYS) {
    if (raw.attributes && key in raw.attributes) attributes[key] = raw.attributes[key];
  }
  return {
    entityId,
    name: raw.attributes?.friendly_name?.trim() || entityId,
    state: typeof raw.state === "string" ? raw.state : "",
    unit: typeof unit === "string" && unit ? unit : null,
    domain: entityDomain(entityId),
    deviceClass: typeof deviceClass === "string" && deviceClass ? deviceClass : null,
    attributes,
  };
}

/** The user's Home Assistant connection, or null. */
async function loadConnection(connectionId: string, userId: string) {
  const [conn] = await db
    .select()
    .from(integrationConnection)
    .where(
      and(eq(integrationConnection.id, connectionId), eq(integrationConnection.userId, userId)),
    )
    .limit(1);
  if (!conn || conn.providerId !== HA_PROVIDER_ID) return null;
  return conn;
}

const stateReads = new Map<string, Promise<RawState[]>>();

function readStates(conn: typeof integrationConnection.$inferSelect) {
  const key = connectionCacheKey(conn);
  const existing = stateReads.get(key);
  if (existing) return existing;
  const pending = connectionJson<RawState[]>(conn, "/api/states", "GET", 4 * 1024 * 1024);
  stateReads.set(key, pending);
  const clear = () => {
    if (stateReads.get(key) === pending) stateReads.delete(key);
  };
  void pending.then(() => setTimeout(clear, 1000).unref(), clear);
  return pending;
}

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const url = new URL(request.url);
  const connectionId = url.searchParams.get("connectionId") ?? "";
  if (!connectionId) return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });

  const ids = new Set(
    (url.searchParams.get("ids") ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );

  const conn = await loadConnection(connectionId, session.user.id);
  if (!conn) return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });

  try {
    const states = await readStates(conn);
    const entities = (Array.isArray(states) ? states : [])
      .map(normalize)
      .filter((entity): entity is HaEntity => entity !== null)
      .filter((entity) => ids.size === 0 || ids.has(entity.entityId))
      .sort((a, b) => a.domain.localeCompare(b.domain) || a.name.localeCompare(b.name))
      .slice(0, MAX_ENTITIES);
    return NextResponse.json({ entities });
  } catch {
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}

const serviceSchema = z.object({
  connectionId: z.string().min(1),
  entityId: z.string().trim().max(255).regex(ENTITY_ID, "Invalid entity_id"),
  /** The service to call ("set_temperature", "media_play", …); absent means toggle a switch-like entity. */
  service: z.string().trim().max(64).optional(),
  /** The service data; only the known keys survive (see lib/homeassistant.ts). */
  data: z.record(z.string(), z.unknown()).optional(),
});

/** POST /api/homeassistant — calls an allowlisted service on one control entity. */
export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const parsed = serviceSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION", { issues: parsed.error.issues }), {
      status: 400,
    });
  }

  const domain = entityDomain(parsed.data.entityId);
  // Without a service the older widgets toggle; either way only the allowlist may proceed.
  const service = parsed.data.service ?? (isHaSwitchDomain(domain) ? "toggle" : undefined);
  if (!service || !isHaControlService(domain, service)) {
    return NextResponse.json(await apiErrorBody("NOT_ALLOWED"), { status: 400 });
  }

  const conn = await loadConnection(parsed.data.connectionId, session.user.id);
  if (!conn) return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });

  try {
    await connectionJson(
      conn,
      `/api/services/${domain}/${service}`,
      "POST",
      256 * 1024,
      JSON.stringify({
        entity_id: parsed.data.entityId,
        ...sanitizeHaServiceData(parsed.data.data),
      }),
    );
    stateReads.delete(connectionCacheKey(conn));
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}
