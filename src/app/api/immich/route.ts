import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import {
  fetchImmichAlbums,
  fetchImmichAssetIds,
  fetchImmichPeople,
  fetchImmichStatistics,
} from "@/lib/immich-api";

/**
 * GET /api/immich — the pickers' and the widget's data through a connection.
 *
 * ?connectionId=<id>&kind=albums|people → [{id, name}] for the editor.
 * ?connectionId=<id>&kind=assets&albumId=<id> (or personId=<id>) → {assetIds: [...]}.
 * The API key stays in the connection; thumbnails stream through ../immich/image.
 */
export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const params = new URL(request.url).searchParams;
  const connectionId = params.get("connectionId") ?? "";
  const kind = params.get("kind") ?? "albums";
  if (!connectionId) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }

  const [conn] = await db
    .select()
    .from(integrationConnection)
    .where(
      and(
        eq(integrationConnection.id, connectionId),
        eq(integrationConnection.userId, session.user.id),
        eq(integrationConnection.providerId, "immich"),
      ),
    )
    .limit(1);
  if (!conn) {
    return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
  }

  try {
    if (kind === "statistics") {
      return NextResponse.json({ statistics: await fetchImmichStatistics(conn) });
    }
    if (kind === "albums") {
      return NextResponse.json({ items: await fetchImmichAlbums(conn) });
    }
    if (kind === "people") {
      return NextResponse.json({ items: await fetchImmichPeople(conn) });
    }
    if (kind === "assets") {
      const albumId = params.get("albumId") ?? undefined;
      const personId = params.get("personId") ?? undefined;
      if (!albumId && !personId) {
        return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
      }
      const assetIds = await fetchImmichAssetIds(conn, { albumId, personId });
      return NextResponse.json({ assetIds });
    }
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  } catch {
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}
