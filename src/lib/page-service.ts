import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { insertReturning } from "@/db/helpers";
import { page } from "@/db/schema";
import { type PageSummary, START_SLUG } from "@/lib/pages";
import { slugify, uniqueSlug } from "@/lib/slug";
import { isUniqueViolation } from "@/lib/sql-errors";

/** Retry only real slug conflicts; the reserved start slug is never generated for ordinary pages. */
export async function createNamedPage(userId: string, title: string, icon: string | null) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const existing = await db.select({ slug: page.slug }).from(page).where(eq(page.userId, userId));
    const taken = new Set([START_SLUG, ...existing.map((row) => row.slug)]);
    const slug = uniqueSlug(slugify(title), taken);
    const now = new Date();
    try {
      return await insertReturning(
        page,
        {
          id: randomUUID(),
          userId,
          title,
          icon,
          slug,
          position: existing.length,
          createdAt: now,
          updatedAt: now,
        },
        page.id,
      );
    } catch (error) {
      if (!isUniqueViolation(error) || attempt === 19) throw error;
    }
  }
  throw new Error("Could not allocate a page slug");
}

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
  try {
    return await insertReturning(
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
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const [created] = await db
      .select()
      .from(page)
      .where(and(eq(page.userId, userId), eq(page.slug, START_SLUG)))
      .limit(1);
    if (!created) throw error;
    return created;
  }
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
