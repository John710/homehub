import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { page } from "@/db/schema";
import { auth } from "@/lib/auth";
import { pageUpdateSchema, START_SLUG } from "@/lib/pages";

type RouteContext = { params: Promise<{ id: string }> };

/** PATCH /api/pages/:id — обновить страницу (title/icon/position). */
export async function PATCH(request: Request, { params }: RouteContext) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const { id } = await params;
  const body = await request.json().catch(() => null);
  const parsed = pageUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION", issues: parsed.error.issues }, { status: 400 });
  }

  const [updated] = await db
    .update(page)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(and(eq(page.id, id), eq(page.userId, session.user.id)))
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  return NextResponse.json({ page: updated });
}

/** DELETE /api/pages/:id — удалить страницу (виджеты уйдут каскадом). */
export async function DELETE(_request: Request, { params }: RouteContext) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const { id } = await params;

  const row = await db
    .select({ slug: page.slug })
    .from(page)
    .where(and(eq(page.id, id), eq(page.userId, session.user.id)))
    .get();
  if (!row) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  if (row.slug === START_SLUG) {
    return NextResponse.json({ error: "START_PAGE" }, { status: 403 });
  }

  await db.delete(page).where(and(eq(page.id, id), eq(page.userId, session.user.id)));
  return NextResponse.json({ ok: true });
}
