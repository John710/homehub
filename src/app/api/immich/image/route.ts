import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rasterContentType } from "@/lib/image-content";
import { fetchImmichThumbnail } from "@/lib/immich-api";

/**
 * GET /api/immich/image?connectionId=<id>&assetId=<id> — one preview thumbnail, streamed
 * from the Immich server with the connection's API key (the browser never sees it).
 * An asset id is a UUID; anything else is refused before it can steer the upstream path.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const querySchema = z.object({
  connectionId: z.string().trim().min(1).max(64),
  assetId: z.string().trim().regex(UUID),
});

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const params = new URL(request.url).searchParams;
  const parsed = querySchema.safeParse({
    connectionId: params.get("connectionId") ?? "",
    assetId: params.get("assetId") ?? "",
  });
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }

  const [conn] = await db
    .select()
    .from(integrationConnection)
    .where(
      and(
        eq(integrationConnection.id, parsed.data.connectionId),
        eq(integrationConnection.userId, session.user.id),
        eq(integrationConnection.providerId, "immich"),
      ),
    )
    .limit(1);
  if (!conn) {
    return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
  }

  try {
    const thumb = await fetchImmichThumbnail(conn, parsed.data.assetId);
    const contentType = rasterContentType(thumb.body);
    if (!contentType) throw new Error("Invalid preview image");
    return new NextResponse(new Uint8Array(thumb.body), {
      headers: {
        "content-type": contentType,
        "x-content-type-options": "nosniff",
        "cache-control": "private, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}
