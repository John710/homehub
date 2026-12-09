import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { page } from "@/db/schema";
import { auth } from "@/lib/auth";
import { pageCreateSchema } from "@/lib/pages";
import { slugify, uniqueSlug } from "@/lib/slug";

/** GET /api/pages — список страниц текущего пользователя. */
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const rows = await db
    .select()
    .from(page)
    .where(eq(page.userId, session.user.id))
    .orderBy(asc(page.position), asc(page.createdAt));

  return NextResponse.json({ pages: rows });
}

/** POST /api/pages — создать страницу. */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = pageCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION", issues: parsed.error.issues }, { status: 400 });
  }

  const existing = await db
    .select({ slug: page.slug })
    .from(page)
    .where(eq(page.userId, session.user.id));
  const slug = uniqueSlug(slugify(parsed.data.title), new Set(existing.map((r) => r.slug)));

  const now = new Date();
  const [created] = await db
    .insert(page)
    .values({
      id: randomUUID(),
      userId: session.user.id,
      title: parsed.data.title,
      slug,
      icon: parsed.data.icon ?? null,
      position: existing.length,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return NextResponse.json({ page: created }, { status: 201 });
}
