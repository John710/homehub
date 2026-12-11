import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { connectionUpdateSchema } from "@/lib/connections";
import { encryptSecret } from "@/lib/crypto";
import { safeJson } from "@/lib/tenant";

type RouteContext = { params: Promise<{ id: string }> };

/** PATCH /api/connections/:id — update a connection. */
export async function PATCH(request: Request, { params }: RouteContext) {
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

  const [updated] = await db
    .update(integrationConnection)
    .set(patch)
    .where(and(eq(integrationConnection.id, id), eq(integrationConnection.userId, session.user.id)))
    .returning();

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
export async function DELETE(_request: Request, { params }: RouteContext) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const { id } = await params;
  const [deleted] = await db
    .delete(integrationConnection)
    .where(and(eq(integrationConnection.id, id), eq(integrationConnection.userId, session.user.id)))
    .returning({ id: integrationConnection.id });

  if (!deleted) return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });
  return NextResponse.json({ ok: true });
}
