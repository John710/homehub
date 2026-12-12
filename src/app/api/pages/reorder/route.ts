import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { page } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { getSession } from "@/lib/guard";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";

const reorderSchema = z.object({
  ids: z.array(z.string().min(1)).max(500),
});

/** PUT /api/pages/reorder — save page order (position = index). */
export async function PUT(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await getSession();
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const parsed = reorderSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION", { issues: parsed.error.issues }), {
      status: 400,
    });
  }

  const owned = await db.select({ id: page.id }).from(page).where(eq(page.userId, session.user.id));
  const ownedIds = new Set(owned.map((row) => row.id));

  const now = new Date();
  let position = 0;
  for (const id of parsed.data.ids) {
    if (!ownedIds.has(id)) continue;
    await db
      .update(page)
      .set({ position, updatedAt: now })
      .where(and(eq(page.id, id), eq(page.userId, session.user.id)));
    position += 1;
  }

  return NextResponse.json({ ok: true, count: position });
}
