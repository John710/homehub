import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { pushSubscription } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { assertUrlAllowed } from "@/lib/ssrf";

const bodySchema = z.object({
  subscription: z.object({
    endpoint: z
      .string()
      .trim()
      .url()
      .max(768)
      .refine(
        (value) =>
          new URL(value).protocol === "https:" &&
          !new URL(value).username &&
          !new URL(value).password,
      ),
    keys: z.object({
      p256dh: z.string().min(1).max(500),
      auth: z.string().min(1).max(500),
    }),
  }),
});

/** Prove that the browser's endpoint is registered to the current account. */
export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });
  const endpoint = new URL(request.url).searchParams.get("endpoint") ?? "";
  const [owned] = await db
    .select({ id: pushSubscription.id })
    .from(pushSubscription)
    .where(
      and(eq(pushSubscription.endpoint, endpoint), eq(pushSubscription.userId, session.user.id)),
    )
    .limit(1);
  return NextResponse.json({ subscribed: Boolean(owned) });
}

/** POST /api/push/subscribe — upserts a browser push subscription for the caller (as in FinApp). */
export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }
  const sub = parsed.data.subscription;
  try {
    await assertUrlAllowed(sub.endpoint);
  } catch {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }

  const [existing] = await db
    .select({ id: pushSubscription.id })
    .from(pushSubscription)
    .where(eq(pushSubscription.endpoint, sub.endpoint))
    .limit(1);
  if (existing) {
    await db
      .update(pushSubscription)
      .set({ userId: session.user.id, p256Dh: sub.keys.p256dh, auth: sub.keys.auth })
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
