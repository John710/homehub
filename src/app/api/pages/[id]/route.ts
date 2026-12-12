import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { updateReturning } from "@/db/helpers";
import { page } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { pageUpdateSchema, START_SLUG } from "@/lib/pages";

type RouteContext = { params: Promise<{ id: string }> };

/** PATCH /api/pages/:id — update a page (title/icon/position). */
export async function PATCH(request: Request, { params }: RouteContext) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });
  }

  const { id } = await params;
  const body = await request.json().catch(() => null);
  const parsed = pageUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION", { issues: parsed.error.issues }), {
      status: 400,
    });
  }

  const updated = await updateReturning(
    page,
    page.id,
    id,
    { ...parsed.data, updatedAt: new Date() },
    eq(page.userId, session.user.id),
  );

  if (!updated) {
    return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });
  }
  return NextResponse.json({ page: { ...updated, isStart: updated.slug === START_SLUG } });
}

/** DELETE /api/pages/:id — delete a page (widgets go away in cascade). */
export async function DELETE(request: Request, { params }: RouteContext) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });
  }

  const { id } = await params;

  const [row] = await db
    .select({ slug: page.slug })
    .from(page)
    .where(and(eq(page.id, id), eq(page.userId, session.user.id)))
    .limit(1);
  if (!row) {
    return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });
  }
  if (row.slug === START_SLUG) {
    return NextResponse.json(await apiErrorBody("START_PAGE"), { status: 403 });
  }

  await db.delete(page).where(and(eq(page.id, id), eq(page.userId, session.user.id)));
  return NextResponse.json({ ok: true });
}
