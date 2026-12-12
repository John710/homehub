import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import {
  crowdsecCanUnban,
  deleteCrowdsecDecision,
  fetchCrowdsecDecisionForValue,
  fetchCrowdsecDecisions,
} from "@/lib/crowdsec";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";

/**
 * /api/crowdsec — the CrowdSec widget's data and unban action.
 *
 * GET  ?connectionId=<id> — the current LAPI decision set plus `canUnban` (whether the
 * connection secret carries machine credentials for the DELETE endpoint).
 * POST {connectionId, decisionId} — expires one decision (the unban button).
 */

type ConnectionRow = typeof integrationConnection.$inferSelect;

async function loadConnection(connectionId: string, userId: string): Promise<ConnectionRow | null> {
  const [conn] = await db
    .select()
    .from(integrationConnection)
    .where(
      and(
        eq(integrationConnection.id, connectionId),
        eq(integrationConnection.userId, userId),
        eq(integrationConnection.providerId, "crowdsec"),
      ),
    )
    .limit(1);
  return conn ?? null;
}

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const connectionId = new URL(request.url).searchParams.get("connectionId") ?? "";
  if (!connectionId) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }
  const conn = await loadConnection(connectionId, session.user.id);
  if (!conn) {
    return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
  }

  const check = new URL(request.url).searchParams.get("check") ?? "";
  if (check) {
    if (check.length > 64 || !/^[0-9A-Za-z.:/-]+$/.test(check)) {
      return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
    }
    try {
      return NextResponse.json({ decisions: await fetchCrowdsecDecisionForValue(conn, check) });
    } catch (err) {
      console.warn(
        { err: err instanceof Error ? err.message : String(err) },
        "crowdsec check failed",
      );
      return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
    }
  }

  try {
    const { decisions, deletedCount } = await fetchCrowdsecDecisions(conn);
    return NextResponse.json({
      decisions,
      deletedCount,
      canUnban: crowdsecCanUnban(conn),
    });
  } catch (err) {
    console.warn({ err: err instanceof Error ? err.message : String(err) }, "crowdsec api failed");
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}

const postSchema = z.object({
  connectionId: z.string().trim().min(1).max(64),
  decisionId: z.number().int().positive(),
});

export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const parsed = postSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }
  const conn = await loadConnection(parsed.data.connectionId, session.user.id);
  if (!conn) {
    return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
  }

  try {
    await deleteCrowdsecDecision(conn, parsed.data.decisionId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn({ err: message }, "crowdsec unban failed");
    // A rejected machine login deserves its own words, not a generic "unavailable".
    const code = message.includes("machine") ? "CROWDSEC_LOGIN_FAILED" : "UNAVAILABLE";
    return NextResponse.json(await apiErrorBody(code), { status: 502 });
  }
}
