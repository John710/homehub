import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { pushSubscription } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";

const bodySchema = z.object({
  subscription: z.object({
    endpoint: z.string().trim().min(1).max(2000),
    keys: z.object({
      p256dh: z.string().min(1).max(500),
      auth: z.string().min(1).max(500),
    }),
  }),
});

/** POST /api/push/subscribe — upserts a browser push subscription for the caller (as in FinApp). */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }
  const sub = parsed.data.subscription;

  const [existing] = await db
    .select({ id: pushSubscription.id })
    .from(pushSubscription)
    .where(
      and(
        eq(pushSubscription.userId, session.user.id),
        eq(pushSubscription.endpoint, sub.endpoint),
      ),
    )
    .limit(1);
  if (existing) {
    await db
      .update(pushSubscription)
      .set({ p256Dh: sub.keys.p256dh, auth: sub.keys.auth })
      .where(eq(pushSubscription.id, existing.id));
  } else {
    await db.insert(pushSubscription).values({
      id: randomUUID(),
      userId: session.user.id,
      endpoint: sub.endpoint,
      p256Dh: sub.keys.p256dh,
      auth: sub.keys.auth,
      createdAt: new Date(),
    });
  }
  return NextResponse.json({ success: true });
}
