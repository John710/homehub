import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { fetchForkopState, switchForkopProxy } from "@/lib/forkop-api";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";

/**
 * /api/forkop — the Forkop selector state and switching, through sing-box's Clash API.
 *
 * GET  ?connectionId=<id>&port=9090&group=StressKVN-out — current choice, options, delays.
 * POST {connectionId, port, group, name} — forces the selector onto one of its options.
 * The router is reached at its connection host on the Clash port; no secret is involved.
 */
const DEFAULT_PORT = 9090;
const DEFAULT_GROUP = "StressKVN-out";

const postSchema = z.object({
  connectionId: z.string().trim().min(1).max(64),
  port: z.number().int().min(1).max(65535).default(DEFAULT_PORT),
  group: z.string().trim().min(1).max(80).default(DEFAULT_GROUP),
  name: z.string().trim().min(1).max(120),
});

async function loadConnection(connectionId: string, userId: string) {
  const [conn] = await db
    .select()
    .from(integrationConnection)
    .where(
      and(
        eq(integrationConnection.id, connectionId),
        eq(integrationConnection.userId, userId),
        eq(integrationConnection.providerId, "openwrt"),
      ),
    )
    .limit(1);
  return conn ?? null;
}

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const params = new URL(request.url).searchParams;
  const connectionId = params.get("connectionId") ?? "";
  if (!connectionId) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }
  const portRaw = Number(params.get("port") ?? DEFAULT_PORT);
  const port =
    Number.isInteger(portRaw) && portRaw >= 1 && portRaw <= 65535 ? portRaw : DEFAULT_PORT;
  const group = (params.get("group") ?? "").trim() || DEFAULT_GROUP;

  const conn = await loadConnection(connectionId, session.user.id);
  if (!conn) {
    return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
  }

  try {
    return NextResponse.json(await fetchForkopState(conn, port, group));
  } catch {
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}

export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const parsed = postSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }

  const conn = await loadConnection(parsed.data.connectionId, session.user.id);
  if (!conn) {
    return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
  }

  try {
    await switchForkopProxy(conn, parsed.data.port, parsed.data.group, parsed.data.name);
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}
