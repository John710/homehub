/**
 * HomeHub — web-push delivery, as in FinApp.
 *
 * Everything needed (the user's VAPID keys and subscriptions) is read from the DB first and
 * the connection given back before any network I/O — a single push send can take seconds.
 * Dead subscriptions (404/410 from the push service) are cleaned up as they are found.
 */

import { and, eq } from "drizzle-orm";
import { sendNotification } from "web-push";
import { db } from "@/db";
import { pushSubscription, user } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";

const PUSH_SEND_TIMEOUT_MS = 10_000;
const CONCURRENCY = 5;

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
      p256Dh: pushSubscription.p256Dh,
      auth: pushSubscription.auth,
    })
    .from(pushSubscription)
    .where(eq(pushSubscription.userId, userId));

  let sent = 0;
  let failed = 0;

  const sendOne = async (sub: (typeof subs)[number]) => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      await Promise.race([
        sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256Dh, auth: sub.auth },
          },
          payload,
          {
            vapidDetails: {
              subject: userRow.subject || "mailto:admin@localhost",
              publicKey: userRow.publicKey as string,
              privateKey,
            },
          },
        ),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("Push send timeout")), PUSH_SEND_TIMEOUT_MS);
        }),
      ]);
      sent++;
    } catch (err) {
      const e = err as { statusCode?: number; message?: string };
      console.warn({ statusCode: e.statusCode, message: e.message }, "Push send failed");
      if (e.statusCode === 410 || e.statusCode === 404) {
        try {
          await db
            .delete(pushSubscription)
            .where(
              and(eq(pushSubscription.endpoint, sub.endpoint), eq(pushSubscription.userId, userId)),
            );
        } catch (delErr) {
          console.error({ err: delErr }, "Failed to delete stale push subscription");
        }
      }
      failed++;
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  for (let i = 0; i < subs.length; i += CONCURRENCY) {
    await Promise.all(subs.slice(i, i + CONCURRENCY).map(sendOne));
  }

  return { sent, failed };
}
