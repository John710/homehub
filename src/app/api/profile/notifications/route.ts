import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { user } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";

/**
 * GET/PATCH /api/profile/notifications — the caller's external-notification settings.
 *
 * The shoutrrr URL is a secret: it is never sent back in full, only a mask. Sending the mask
 * back unchanged means "keep the stored value" (as in FinApp's settings).
 */
const MASK = "••••••••••";

/** GET — the masked shoutrrr URL (or null) and the VAPID subject the keys were made for. */
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const [row] = await db
    .select({
      shoutrrrUrl: user.shoutrrrUrl,
      vapidSubject: user.vapidSubject,
      vapidPublicKey: user.vapidPublicKey,
    })
    .from(user)
    .where(eq(user.id, session.user.id))
    .limit(1);

  return NextResponse.json({
    shoutrrrUrl: row?.shoutrrrUrl ? MASK : null,
    vapidSubjectEmail: (row?.vapidSubject ?? "").replace(/^mailto:/i, "") || null,
    vapidConfigured: Boolean(row?.vapidPublicKey),
  });
}

const patchSchema = z.object({
  shoutrrrUrl: z.string().trim().max(2000).nullable().optional(),
});

/** PATCH { shoutrrrUrl } — stores it encrypted; the mask sent back keeps the stored value. */
export async function PATCH(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || parsed.data.shoutrrrUrl === undefined) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }

  const value = parsed.data.shoutrrrUrl;
  if (value !== MASK) {
    await db
      .update(user)
      .set({
        shoutrrrUrl: value ? encryptSecret(value) : null,
        updatedAt: new Date(),
      })
      .where(eq(user.id, session.user.id));
  }
  return NextResponse.json({ success: true });
}
