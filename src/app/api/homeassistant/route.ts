import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { connectionJson } from "@/lib/connection-http";
import { entityDomain, isHaSwitchDomain } from "@/lib/homeassistant";

/**
 * /api/homeassistant — Home Assistant through a connection.
 *
 * GET  ?connectionId=<id>&ids=<a,b> — the state of the entities. Without `ids` the whole catalogue
 *      goes out, which is what the widget editor needs to offer every device; the widget itself asks
 *      only for the entities it shows.
 * POST { connectionId, entityId } — toggles a switch-like entity.
 *
 * The long-lived token stays in the connection: the browser never sees it.
 */

/** The provider id of the Home Assistant connections (see lib/infra.ts). */
export const HA_PROVIDER_ID = "homeassistant";

/** The most entities one answer may carry, so a huge installation cannot flood the editor. */
const MAX_ENTITIES = 2000;

/** An entity id: a domain, a dot, an object id. */
const ENTITY_ID = /^[a-z_]+\.[a-z0-9_]+$/;

interface RawState {
  entity_id?: string;
  state?: string;
  attributes?: {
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
}

function normalize(raw: RawState): HaEntity | null {
  const entityId = typeof raw.entity_id === "string" ? raw.entity_id : "";
  if (!entityId) return null;
  const unit = raw.attributes?.unit_of_measurement;
  const deviceClass = raw.attributes?.device_class;
  return {
    entityId,
    name: raw.attributes?.friendly_name?.trim() || entityId,
    state: typeof raw.state === "string" ? raw.state : "",
    unit: typeof unit === "string" && unit ? unit : null,
    domain: entityDomain(entityId),
    deviceClass: typeof deviceClass === "string" && deviceClass ? deviceClass : null,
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
    const states = await connectionJson<RawState[]>(conn, "/api/states", "GET", 4 * 1024 * 1024);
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

const toggleSchema = z.object({
  connectionId: z.string().min(1),
  entityId: z.string().trim().max(255).regex(ENTITY_ID, "Invalid entity_id"),
});

/** POST /api/homeassistant — toggles a switch-like entity (light, switch, input_boolean, fan). */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const parsed = toggleSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION", { issues: parsed.error.issues }), {
      status: 400,
    });
  }

  const domain = entityDomain(parsed.data.entityId);
  // Only the switch-like domains may be toggled, whatever the config says.
  if (!isHaSwitchDomain(domain)) {
    return NextResponse.json(await apiErrorBody("NOT_ALLOWED"), { status: 400 });
  }

  const conn = await loadConnection(parsed.data.connectionId, session.user.id);
  if (!conn) return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });

  try {
    await connectionJson(
      conn,
      `/api/services/${domain}/toggle`,
      "POST",
      256 * 1024,
      JSON.stringify({ entity_id: parsed.data.entityId }),
    );
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}
