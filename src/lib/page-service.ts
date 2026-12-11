import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { insertReturning } from "@/db/helpers";
import { page } from "@/db/schema";
import { type PageSummary, START_SLUG } from "@/lib/pages";

/**
 * The user's start page: always exists and opens at "/".
 * Created on first access if it does not exist yet.
 */
export async function ensureStartPage(userId: string, title: string) {
  const [existing] = await db
    .select()
    .from(page)
    .where(and(eq(page.userId, userId), eq(page.slug, START_SLUG)))
    .limit(1);
  if (existing) return existing;

  const now = new Date();
  return insertReturning(
    page,
    {
      id: randomUUID(),
      userId,
      title,
      slug: START_SLUG,
      icon: null,
      position: 0,
      createdAt: now,
      updatedAt: now,
    },
    page.id,
  );
}

/** The user's pages in the order they are shown (the header and the settings list). */
export async function listPages(userId: string): Promise<PageSummary[]> {
  const rows = await db
    .select({ id: page.id, title: page.title, slug: page.slug, icon: page.icon })
    .from(page)
    .where(eq(page.userId, userId))
    .orderBy(asc(page.position), asc(page.createdAt));

  return rows.map((row) => ({ ...row, isStart: row.slug === START_SLUG }));
}
