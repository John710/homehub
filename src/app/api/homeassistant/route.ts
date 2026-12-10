import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { auth } from "@/lib/auth";
import { connectionJson } from "@/lib/connection-http";

/**
 * GET /api/homeassistant?connectionId=<id>&ids=<a,b> — the state of the Home Assistant entities.
 *
 * Without `ids` the whole catalogue goes out, which is what the widget editor needs to offer every
 * device; the widget itself asks only for the entities it shows. The long-lived token stays in the
 * connection: the browser never sees it.
 */

/** The provider id of the Home Assistant connections (see lib/infra.ts). */
export const HA_PROVIDER_ID = "homeassistant";

/** The most entities one answer may carry, so a huge installation cannot flood the editor. */
const MAX_ENTITIES = 2000;

interface RawState {
  entity_id?: string;
  state?: string;
  attributes?: { friendly_name?: string; unit_of_measurement?: string };
}

export interface HaEntity {
  entityId: string;
  name: string;
  state: string;
  unit: string | null;
  domain: string;
}

function normalize(raw: RawState): HaEntity | null {
  const entityId = typeof raw.entity_id === "string" ? raw.entity_id : "";
  if (!entityId) return null;
  const unit = raw.attributes?.unit_of_measurement;
  return {
    entityId,
    name: raw.attributes?.friendly_name?.trim() || entityId,
    state: typeof raw.state === "string" ? raw.state : "",
    unit: typeof unit === "string" && unit ? unit : null,
    domain: entityId.split(".")[0] ?? "",
  };
}

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const url = new URL(request.url);
  const connectionId = url.searchParams.get("connectionId") ?? "";
  if (!connectionId) return NextResponse.json({ error: "VALIDATION" }, { status: 400 });

  const ids = new Set(
    (url.searchParams.get("ids") ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );

  const conn = db
    .select()
    .from(integrationConnection)
    .where(
      and(
        eq(integrationConnection.id, connectionId),
        eq(integrationConnection.userId, session.user.id),
      ),
    )
    .get();
  if (!conn || conn.providerId !== HA_PROVIDER_ID) {
    return NextResponse.json({ error: "CONNECTION_NOT_FOUND" }, { status: 404 });
  }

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
    return NextResponse.json({ error: "UNAVAILABLE" }, { status: 502 });
  }
}
