import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { page } from "@/db/schema";
import { getSession } from "@/lib/guard";

const reorderSchema = z.object({
  ids: z.array(z.string().min(1)).max(500),
});

/** PUT /api/pages/reorder — сохранить порядок страниц (position = индекс). */
export async function PUT(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const parsed = reorderSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION", issues: parsed.error.issues }, { status: 400 });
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
