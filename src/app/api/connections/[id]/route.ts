import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { deleteReturning, updateReturning } from "@/db/helpers";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { connectionUpdateSchema } from "@/lib/connections";
import { buildCrowdsecSecret, parseCrowdsecSecret } from "@/lib/crowdsec";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { withDbLock } from "@/lib/db-lock";
import { removeGeoDatabase } from "@/lib/geoip";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { isUniqueViolation } from "@/lib/sql-errors";
import { safeJson } from "@/lib/tenant";

type RouteContext = { params: Promise<{ id: string }> };

/** PATCH /api/connections/:id — update a connection. */
export async function PATCH(request: Request, { params }: RouteContext) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const { id } = await params;
  const parsed = connectionUpdateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION", { issues: parsed.error.issues }), {
      status: 400,
    });
  }

  const patch: Partial<typeof integrationConnection.$inferInsert> = { updatedAt: new Date() };
  if (parsed.data.baseUrl !== undefined) patch.baseUrl = parsed.data.baseUrl;
  if (parsed.data.authType !== undefined) patch.authType = parsed.data.authType;
  if (parsed.data.extra !== undefined) patch.extraJson = JSON.stringify(parsed.data.extra);
  if (parsed.data.secret !== undefined) {
    patch.secretBlob = parsed.data.secret ? encryptSecret(parsed.data.secret) : null;
  }
  // CrowdSec: a filled machine password re-assembles the stored secret (the typed secret's
  // key wins, else the stored key) — the password itself never travels in extras.
  if (parsed.data.machinePassword) {
    const [existing] = await db
      .select({ secretBlob: integrationConnection.secretBlob })
      .from(integrationConnection)
      .where(
        and(eq(integrationConnection.id, id), eq(integrationConnection.userId, session.user.id)),
      )
      .limit(1);
    const storedKey = existing?.secretBlob
      ? parseCrowdsecSecret(decryptSecret(existing.secretBlob)).apiKey
      : "";
    const typedKey = parsed.data.secret ? parseCrowdsecSecret(parsed.data.secret).apiKey : "";
    const combined = buildCrowdsecSecret(
      typedKey || storedKey,
      parsed.data.machineId ?? "",
      parsed.data.machinePassword,
    );
    patch.secretBlob = combined ? encryptSecret(combined) : null;
  }

  let updated: typeof integrationConnection.$inferSelect | undefined;
  try {
    updated = await updateReturning(
      integrationConnection,
      integrationConnection.id,
      id,
      patch,
      eq(integrationConnection.userId, session.user.id),
    );
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    return NextResponse.json(await apiErrorBody("ALREADY_EXISTS"), { status: 409 });
  }

  if (!updated) return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });

  return NextResponse.json({
    connection: {
      id: updated.id,
      providerKind: updated.providerKind,
      providerId: updated.providerId,
      baseUrl: updated.baseUrl,
      authType: updated.authType,
      extra: safeJson(updated.extraJson),
      hasSecret: Boolean(updated.secretBlob),
    },
  });
}

/** DELETE /api/connections/:id — delete a connection. */
export async function DELETE(request: Request, { params }: RouteContext) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const { id } = await params;
  return withDbLock(`geoip:${id}`, async () => {
    const deleted = await deleteReturning(
      integrationConnection,
      integrationConnection.id,
      id,
      eq(integrationConnection.userId, session.user.id),
    );

    if (!deleted) return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });
    if (deleted.providerId === "crowdsec") await removeGeoDatabase(id);
    return NextResponse.json({ ok: true });
  });
}
