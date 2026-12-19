import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { generateVAPIDKeys } from "web-push";
import { z } from "zod";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { deliveryStore } from "@/lib/profile-delivery";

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
  await deliveryStore.setVapid(session.user.id, { ...keys, subject: mailtoSubject });
  return NextResponse.json({ publicKey: keys.publicKey, subject: mailtoSubject });
}
