import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { user } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import {
  HA_UNAVAILABLE_ALL_KEY,
  isNotificationType,
  parseNotificationPrefs,
  resolveNotificationPrefs,
  shoutrrrTargetsValid,
} from "@/lib/notify-types";

/**
 * GET/PATCH /api/profile/notifications — the caller's external-notification settings.
 *
 * The shoutrrr URL is a secret: it is never sent back in full, only a mask. Sending the mask
 * back unchanged means "keep the stored value" (as in FinApp's settings). The per-source
 * switches ride along: GET resolves them (absent = on), PATCH merges single toggles.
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
      notificationPrefsJson: user.notificationPrefsJson,
    })
    .from(user)
    .where(eq(user.id, session.user.id))
    .limit(1);

  return NextResponse.json({
    shoutrrrUrl: row?.shoutrrrUrl ? MASK : null,
    vapidSubjectEmail: (row?.vapidSubject ?? "").replace(/^mailto:/i, "") || null,
    vapidConfigured: Boolean(row?.vapidPublicKey),
    notificationPrefs: resolveNotificationPrefs(parseNotificationPrefs(row?.notificationPrefsJson)),
  });
}

const patchSchema = z.object({
  shoutrrrUrl: z.string().trim().max(2000).nullable().optional(),
  notificationPrefs: z.record(z.string(), z.boolean()).optional(),
});

/**
 * PATCH { shoutrrrUrl?, notificationPrefs? } — the shoutrrr URL is stored encrypted (the
 * mask sent back keeps the stored value); the prefs merge into the stored switches, keeping
 * only known source types.
 */
export async function PATCH(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (
    !parsed.success ||
    (parsed.data.shoutrrrUrl === undefined && parsed.data.notificationPrefs === undefined)
  ) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }

  const patch: Partial<typeof user.$inferInsert> = { updatedAt: new Date() };

  const value = parsed.data.shoutrrrUrl;
  if (value !== undefined && value !== MASK) {
    // A target without a scheme (a bare token or host) cannot be routed by shoutrrr —
    // refuse it here instead of storing an address that silently delivers nowhere.
    if (value && !shoutrrrTargetsValid(value)) {
      return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
    }
    patch.shoutrrrUrl = value ? encryptSecret(value) : null;
  }

  if (parsed.data.notificationPrefs !== undefined) {
    const [row] = await db
      .select({ notificationPrefsJson: user.notificationPrefsJson })
      .from(user)
      .where(eq(user.id, session.user.id))
      .limit(1);
    const merged = parseNotificationPrefs(row?.notificationPrefsJson);
    for (const [type, enabled] of Object.entries(parsed.data.notificationPrefs)) {
      if (isNotificationType(type) || type === HA_UNAVAILABLE_ALL_KEY) merged[type] = enabled;
    }
    patch.notificationPrefsJson = JSON.stringify(merged);
  }

  if (patch.shoutrrrUrl !== undefined || patch.notificationPrefsJson !== undefined) {
    await db.update(user).set(patch).where(eq(user.id, session.user.id));
  }
  return NextResponse.json({ success: true });
}
