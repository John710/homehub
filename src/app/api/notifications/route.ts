import { and, count, desc, eq, isNull } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { notification } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { safeJson } from "@/lib/tenant";

/**
 * /api/notifications — the current user's bell notifications.
 *
 * GET    — the latest fifty, newest first, with the unread count.
 * PATCH  — { id } marks one read, { all: true } marks them all. Notifications are raised
 *          server-side only (lib/notify.ts); the browser never creates them.
 */

/** How many notifications one answer may carry. */
const LIMIT = 50;

async function unreadCount(userId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(notification)
    .where(and(eq(notification.userId, userId), isNull(notification.readAt)))
    .limit(1);
  return row?.n ?? 0;
}

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const requested = Number(new URL(request.url).searchParams.get("limit") ?? LIMIT);
  const limit = Number.isFinite(requested)
    ? Math.min(Math.max(Math.trunc(requested), 1), 100)
    : LIMIT;

  const rows = await db
    .select()
    .from(notification)
    .where(eq(notification.userId, session.user.id))
    .orderBy(desc(notification.createdAt))
    .limit(limit);

  return NextResponse.json({
    notifications: rows.map((row) => ({
      id: row.id,
      type: row.type,
      titleKey: row.titleKey,
      params: safeJson(row.paramsJson),
      bodyKey: row.bodyKey,
      href: row.href,
      readAt: row.readAt ? row.readAt.getTime() : null,
      createdAt: row.createdAt.getTime(),
    })),
    unreadCount: await unreadCount(session.user.id),
  });
}

const patchSchema = z.object({
  id: z.string().trim().max(255).optional(),
  all: z.boolean().optional(),
});

export async function PATCH(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || (!parsed.data.id && parsed.data.all !== true)) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }

  const now = new Date();
  if (parsed.data.all) {
    await db
      .update(notification)
      .set({ readAt: now, activeDedupeKey: null })
      .where(and(eq(notification.userId, session.user.id), isNull(notification.readAt)));
  } else {
    await db
      .update(notification)
      .set({ readAt: now, activeDedupeKey: null })
      .where(
        and(
          eq(notification.id, parsed.data.id as string),
          eq(notification.userId, session.user.id),
        ),
      );
  }

  return NextResponse.json({ unreadCount: await unreadCount(session.user.id) });
}
