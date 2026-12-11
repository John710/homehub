/**
 * HomeHub — raising a panel notification (the header bell).
 *
 * Notifications store message keys plus their parameters, not rendered text, so the bell
 * speaks the reader's language whatever the server's was when the event happened. A
 * `dedupeKey` collapses repeats while a matching notification is still unread (a new image
 * every six hours must not become forty bells): the caller passes one per subject, and a
 * second identical raise is dropped until the first is read.
 */

import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { notification } from "@/db/schema";

export interface NewNotification {
  /** What raised it ("image_update", "status_down", …) — picks the bell's icon. */
  type: string;
  /** Message key of the title (e.g. "notifications.items.imageUpdate"). */
  titleKey: string;
  /** Values for the title/body keys (image name, check label, …). */
  params?: Record<string, string | number>;
  /** Message key of an optional second line. */
  bodyKey?: string;
  /** Where opening the notification goes (a page deep-link, usually). */
  href?: string;
  /** Repeat-collapse key per user (see the module note). */
  dedupeKey?: string;
}

/** Raises a notification for a user. Returns false when an unread twin already stands. */
export async function notifyUser(userId: string, input: NewNotification): Promise<boolean> {
  if (input.dedupeKey) {
    const [existing] = await db
      .select({ id: notification.id })
      .from(notification)
      .where(
        and(
          eq(notification.userId, userId),
          eq(notification.dedupeKey, input.dedupeKey),
          isNull(notification.readAt),
        ),
      )
      .limit(1);
    if (existing) return false;
  }

  await db.insert(notification).values({
    id: randomUUID(),
    userId,
    type: input.type,
    titleKey: input.titleKey,
    paramsJson: JSON.stringify(input.params ?? {}),
    bodyKey: input.bodyKey ?? null,
    href: input.href ?? null,
    dedupeKey: input.dedupeKey ?? null,
    readAt: null,
    createdAt: new Date(),
  });
  return true;
}
