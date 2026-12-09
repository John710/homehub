import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { page } from "@/db/schema";
import { START_SLUG } from "@/lib/pages";

/**
 * Стартовая страница пользователя: существует всегда и открывается на "/".
 * Создаётся при первом обращении, если её ещё нет.
 */
export async function ensureStartPage(userId: string, title: string) {
  const existing = await db
    .select()
    .from(page)
    .where(and(eq(page.userId, userId), eq(page.slug, START_SLUG)))
    .get();
  if (existing) return existing;

  const now = new Date();
  const [created] = await db
    .insert(page)
    .values({
      id: randomUUID(),
      userId,
      title,
      slug: START_SLUG,
      icon: null,
      position: 0,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  return created;
}
