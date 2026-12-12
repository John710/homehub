/**
 * HomeHub — web-push delivery, as in FinApp.
 *
 * Everything needed (the user's VAPID keys and subscriptions) is read from the DB first and
 * the connection given back before any network I/O — a single push send can take seconds.
 * Dead subscriptions (404/410 from the push service) are cleaned up as they are found.
 */

import { and, eq } from "drizzle-orm";
import { generateRequestDetails } from "web-push";
import { db } from "@/db";
import { pushSubscription, user } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { httpRequest } from "@/lib/http";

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
    try {
      if (new URL(sub.endpoint).protocol !== "https:")
        throw new Error("Push endpoint must use HTTPS");
      const request = generateRequestDetails(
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
      );
      const response = await httpRequest(sub.endpoint, {
        method: "POST",
        headers: Object.fromEntries(
          Object.entries(request.headers).map(([key, value]) => [key, String(value)]),
        ),
        body: request.body ?? undefined,
        timeoutMs: PUSH_SEND_TIMEOUT_MS,
        maxBytes: 64 * 1024,
        // A push endpoint is an opaque capability and must not redirect to another recipient.
        maxRedirects: 0,
      });
      if (response.status < 200 || response.status >= 300) {
        throw Object.assign(new Error("Push service rejected delivery"), {
          statusCode: response.status,
        });
      }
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
    }
  };

  for (let i = 0; i < subs.length; i += CONCURRENCY) {
    await Promise.all(subs.slice(i, i + CONCURRENCY).map(sendOne));
  }

  return { sent, failed };
}
