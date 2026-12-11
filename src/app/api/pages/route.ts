import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { insertReturning } from "@/db/helpers";
import { page, widget } from "@/db/schema";
import { apiErrorBody, translateServerMessage } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { pageCreateSchema } from "@/lib/pages";
import { slugify, uniqueSlug } from "@/lib/slug";
import { findTemplate } from "@/lib/templates";
import { validateWidgetConfig } from "@/lib/widgets";

/** GET /api/pages — list of the current user's pages. */
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });
  }

  const rows = await db
    .select()
    .from(page)
    .where(eq(page.userId, session.user.id))
    .orderBy(asc(page.position), asc(page.createdAt));

  return NextResponse.json({ pages: rows });
}

/** POST /api/pages — create a page. */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = pageCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION", { issues: parsed.error.issues }), {
      status: 400,
    });
  }

  const existing = await db
    .select({ slug: page.slug })
    .from(page)
    .where(eq(page.userId, session.user.id));
  const slug = uniqueSlug(slugify(parsed.data.title), new Set(existing.map((r) => r.slug)));

  const now = new Date();
  const created = await insertReturning(
    page,
    {
      id: randomUUID(),
      userId: session.user.id,
      title: parsed.data.title,
      slug,
      icon: parsed.data.icon ?? null,
      position: existing.length,
      createdAt: now,
      updatedAt: now,
    },
    page.id,
  );

  const template = parsed.data.template ? findTemplate(parsed.data.template) : undefined;
  if (template && template.widgets.length > 0) {
    const rows: (typeof widget.$inferInsert)[] = [];
    for (const tw of template.widgets) {
      const valid = validateWidgetConfig(tw.type, tw.config);
      if (!valid.ok) continue;
      const config = { ...valid.config };
      // Seeded link titles are message keys: store them in the creator's language.
      const rawLinks = Array.isArray(tw.config.links) ? tw.config.links : [];
      if (Array.isArray(config.links)) {
        const links = config.links as Record<string, unknown>[];
        config.links = await Promise.all(
          links.map(async (link, index) => {
            const raw = rawLinks[index] as Record<string, unknown> | undefined;
            const titleKey = typeof raw?.titleKey === "string" ? raw.titleKey : undefined;
            if (!titleKey) return link;
            const titleIndex = typeof raw?.titleIndex === "number" ? raw.titleIndex : index + 1;
            return {
              ...link,
              title: await translateServerMessage(titleKey, { index: titleIndex }),
            };
          }),
        );
      }
      rows.push({
        id: randomUUID(),
        pageId: created.id,
        type: tw.type,
        configJson: JSON.stringify(config),
        layoutX: tw.layout.x,
        layoutY: tw.layout.y,
        layoutW: tw.layout.w,
        layoutH: tw.layout.h,
        createdAt: now,
        updatedAt: now,
      });
    }
    if (rows.length > 0) await db.insert(widget).values(rows);
  }

  return NextResponse.json({ page: created }, { status: 201 });
}
