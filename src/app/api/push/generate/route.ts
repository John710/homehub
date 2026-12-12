import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { generateVAPIDKeys } from "web-push";
import { z } from "zod";
import { db } from "@/db";
import { pushSubscription, user } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";

const bodySchema = z.object({ subject: z.string().trim().max(255) });

/** POST /api/push/generate {subject} — fresh VAPID keys; old subscriptions go (as in FinApp). */
export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !/^[^@\s]+@[^@\s]+$/.test(parsed.data.subject)) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }

  const keys = generateVAPIDKeys();
  const mailtoSubject = `mailto:${parsed.data.subject}`;
  await db
    .update(user)
    .set({
      vapidPublicKey: keys.publicKey,
      vapidPrivateKey: encryptSecret(keys.privateKey),
      vapidSubject: mailtoSubject,
      updatedAt: new Date(),
    })
    .where(eq(user.id, session.user.id));
  await db.delete(pushSubscription).where(eq(pushSubscription.userId, session.user.id));
  return NextResponse.json({ publicKey: keys.publicKey, subject: mailtoSubject });
}
