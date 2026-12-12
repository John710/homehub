import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { widget } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { getOwnedPage } from "@/lib/tenant";
import { layoutSaveSchema } from "@/lib/widgets";

type RouteContext = { params: Promise<{ id: string }> };

/** PUT /api/pages/:id/layout — save the grid layout (in a batch). */
export async function PUT(request: Request, { params }: RouteContext) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const { id } = await params;
  if (!(await getOwnedPage(session.user.id, id))) {
    return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });
  }

  const parsed = layoutSaveSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION", { issues: parsed.error.issues }), {
      status: 400,
    });
  }

  const now = new Date();
  for (const item of parsed.data.items) {
    await db
      .update(widget)
      .set({ layoutX: item.x, layoutY: item.y, layoutW: item.w, layoutH: item.h, updatedAt: now })
      .where(and(eq(widget.id, item.id), eq(widget.pageId, id)));
  }

  return NextResponse.json({ ok: true, count: parsed.data.items.length });
}
