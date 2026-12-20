/**
 * HomeHub — web-push delivery, as in FinApp.
 *
 * Everything needed (the user's VAPID keys and subscriptions) is read from the DB first and
 * the connection given back before any network I/O — a single push send can take seconds.
 * Dead subscriptions (404/410 from the push service) are cleaned up as they are found.
 */

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { pushSubscription, user } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { httpRequest } from "@/lib/http";
import { deliverWebPush } from "@/lib/web-push-delivery";

const PUSH_SEND_TIMEOUT_MS = 10_000;

/** Sends one payload to every subscription the user enabled. */
export async function sendPushToAll(
  userId: string,
  payload: string,
): Promise<{ sent: number; failed: number }> {
  const [userRow] = await db
    .select({
      publicKey: user.vapidPublicKey,
      privateKey: user.vapidPrivateKey,
      subject: user.vapidSubject,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!userRow?.publicKey || !userRow?.privateKey) {
    console.warn({ userId }, "sendPushToAll skipped: VAPID keys not configured");
    return { sent: 0, failed: 0 };
  }

  let privateKey: string;
  try {
    privateKey = decryptSecret(userRow.privateKey);
  } catch {
    console.warn({ userId }, "sendPushToAll skipped: VAPID private key cannot be decrypted");
    return { sent: 0, failed: 0 };
  }

  const subs = await db
    .select({
      endpoint: pushSubscription.endpoint,
      p256dh: pushSubscription.p256Dh,
      auth: pushSubscription.auth,
    })
    .from(pushSubscription)
    .where(eq(pushSubscription.userId, userId));

  return deliverWebPush({
    subscriptions: subs,
    vapid: {
      subject: userRow.subject || "mailto:admin@localhost",
      publicKey: userRow.publicKey,
      privateKey,
    },
    payload,
    async post(endpoint, request) {
      const response = await httpRequest(endpoint, {
        method: "POST",
        headers: request.headers,
        body: request.body,
        timeoutMs: PUSH_SEND_TIMEOUT_MS,
        maxBytes: 64 * 1024,
        maxRedirects: 0,
      });
      return response.status;
    },
    async retire(sub) {
      await db
        .delete(pushSubscription)
        .where(
          and(
            eq(pushSubscription.endpoint, sub.endpoint),
            eq(pushSubscription.userId, userId),
            eq(pushSubscription.p256Dh, sub.p256dh),
            eq(pushSubscription.auth, sub.auth),
          ),
        );
    },
  });
}
