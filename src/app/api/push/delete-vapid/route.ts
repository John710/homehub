import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { pushSubscription, user } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";

/** POST /api/push/delete-vapid — removes the VAPID keys and every subscription (as in FinApp). */
export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  await db
    .update(user)
    .set({ vapidPublicKey: null, vapidPrivateKey: null, vapidSubject: null, updatedAt: new Date() })
    .where(eq(user.id, session.user.id));
  await db.delete(pushSubscription).where(eq(pushSubscription.userId, session.user.id));
  return NextResponse.json({ success: true });
}
