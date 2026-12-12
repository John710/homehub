import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { connectionRaw } from "@/lib/connection-http";
import { entityDomain, isHaCameraDomain } from "@/lib/homeassistant";
import { rasterContentType } from "@/lib/image-content";

/**
 * GET /api/homeassistant/camera?connectionId=<id>&entityId=<camera.x>
 *
 * A still snapshot of a camera entity, fetched from Home Assistant with the connection's token
 * and handed straight to the widget. The widget re-asks every few seconds, which is the refresh
 * a snapshot camera offers anyway; nothing is stored here.
 */

const HA_PROVIDER_ID = "homeassistant";
/** An entity id: a domain, a dot, an object id. */
const ENTITY_ID = /^[a-z_]+\.[a-z0-9_]+$/;
/** A camera snapshot is a JPEG; anything bigger is not one. */
const MAX_BYTES = 4 * 1024 * 1024;

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const url = new URL(request.url);
  const connectionId = url.searchParams.get("connectionId") ?? "";
  const entityId = url.searchParams.get("entityId") ?? "";
  if (!connectionId || !ENTITY_ID.test(entityId) || !isHaCameraDomain(entityDomain(entityId))) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }

  const [conn] = await db
    .select()
    .from(integrationConnection)
    .where(
      and(
        eq(integrationConnection.id, connectionId),
        eq(integrationConnection.userId, session.user.id),
      ),
    )
    .limit(1);
  if (!conn || conn.providerId !== HA_PROVIDER_ID) {
    return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
  }

  try {
    const res = await connectionRaw(
      conn,
      `/api/camera_proxy/${encodeURIComponent(entityId)}`,
      "GET",
      MAX_BYTES,
    );
    const contentType = rasterContentType(res.body);
    if (res.status >= 400 || !contentType) {
      return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
    }
    return new NextResponse(new Uint8Array(res.body), {
      headers: {
        "content-type": contentType,
        "x-content-type-options": "nosniff",
        "cache-control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}
