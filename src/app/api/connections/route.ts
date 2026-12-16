import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { insertReturning } from "@/db/helpers";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { connectionCreateSchema } from "@/lib/connections";
import { buildCrowdsecSecret } from "@/lib/crowdsec";
import { encryptSecret } from "@/lib/crypto";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { isUniqueViolation } from "@/lib/sql-errors";
import { safeJson } from "@/lib/tenant";

type ConnectionRow = typeof integrationConnection.$inferSelect;

function toSummary(row: ConnectionRow) {
  return {
    id: row.id,
    providerKind: row.providerKind,
    providerId: row.providerId,
    baseUrl: row.baseUrl,
    authType: row.authType,
    extra: safeJson(row.extraJson),
    hasSecret: Boolean(row.secretBlob),
  };
}

/** GET /api/connections — the user's connections (without secrets). */
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const rows = await db
    .select()
    .from(integrationConnection)
    .where(eq(integrationConnection.userId, session.user.id))
    .orderBy(asc(integrationConnection.providerKind), asc(integrationConnection.providerId));

  return NextResponse.json({ connections: rows.map(toSummary) });
}

/** POST /api/connections — create a connection (the secret is encrypted). */
export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const parsed = connectionCreateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION", { issues: parsed.error.issues }), {
      status: 400,
    });
  }

  const [existing] = await db
    .select({ id: integrationConnection.id })
    .from(integrationConnection)
    .where(
      and(
        eq(integrationConnection.userId, session.user.id),
        eq(integrationConnection.providerKind, parsed.data.providerKind),
        eq(integrationConnection.providerId, parsed.data.providerId),
        eq(integrationConnection.baseUrl, parsed.data.baseUrl),
      ),
    )
    .limit(1);
  if (existing) {
    return NextResponse.json(await apiErrorBody("ALREADY_EXISTS"), { status: 409 });
  }

  // CrowdSec: the form's machine login/password ride inside the encrypted secret.
  const effectiveSecret =
    parsed.data.providerId === "crowdsec" && parsed.data.machinePassword
      ? buildCrowdsecSecret(
          parsed.data.secret ?? "",
          parsed.data.machineId ?? "",
          parsed.data.machinePassword,
        )
      : parsed.data.secret;

  const now = new Date();
  let created: typeof integrationConnection.$inferSelect;
  try {
    created = await insertReturning(
      integrationConnection,
      {
        id: randomUUID(),
        userId: session.user.id,
        providerKind: parsed.data.providerKind,
        providerId: parsed.data.providerId,
        baseUrl: parsed.data.baseUrl,
        authType: parsed.data.authType,
        secretBlob: effectiveSecret ? encryptSecret(effectiveSecret) : null,
        extraJson: JSON.stringify(parsed.data.extra ?? {}),
        createdAt: now,
        updatedAt: now,
      },
      integrationConnection.id,
    );
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    return NextResponse.json(await apiErrorBody("ALREADY_EXISTS"), { status: 409 });
  }

  return NextResponse.json({ connection: toSummary(created) }, { status: 201 });
}
