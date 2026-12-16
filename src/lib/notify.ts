/**
 * HomeHub — raising a panel notification, as in FinApp: in-app bell, web-push and shoutrrr.
 *
 * The bell row stores message keys plus their parameters, so the list speaks the reader's
 * language; the push and shoutrrr channels need finished text, rendered here from the base
 * (Russian) catalog — a background job has no request locale to read. A `dedupeKey` collapses
 * repeats while a matching notification is still unread, across every channel.
 */

import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { notification, user } from "@/db/schema";
import { isNotificationEnabled, parseNotificationPrefs } from "@/lib/notify-types";
import { sendPushToAll } from "@/lib/push";
import { sendShoutrrr } from "@/lib/shoutrrr";
import { isUniqueViolation } from "@/lib/sql-errors";
import { stateKey } from "@/lib/state-key";
import ruMessages from "../../messages/ru.json";

export type NotificationChannel = "bell" | "push" | "shoutrrr";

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
  /** Delivery channels; the caller picks (FinApp: bell + push + shoutrrr for important ones). */
  channels?: NotificationChannel[];
}

/** Renders a message key from the base catalog with `{param}` substitution (push/shoutrrr text). */
function renderText(key: string, params?: Record<string, string | number>): string {
  let node: unknown = ruMessages;
  for (const part of key.split(".")) {
    node =
      node !== null && typeof node === "object"
        ? (node as Record<string, unknown>)[part]
        : undefined;
  }
  const template = typeof node === "string" ? node : key;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    params && name in params ? String(params[name]) : match,
  );
}

/**
 * Raises a notification for a user across the channels asked for.
 * Returns which channels delivered (false for all when an unread twin already stands,
 * or when the user switched this source off in the profile).
 */
export async function notifyUser(
  userId: string,
  input: NewNotification,
): Promise<{ bell: boolean; push: boolean; shoutrrr: boolean }> {
  input = { ...input, dedupeKey: input.dedupeKey ? stateKey(input.dedupeKey) : undefined };
  const result = { bell: false, push: false, shoutrrr: false };
  const channels = input.channels ?? ["bell"];

  const [userRow] = await db
    .select({
      notificationPrefsJson: user.notificationPrefsJson,
      shoutrrrUrl: user.shoutrrrUrl,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (
    userRow &&
    !isNotificationEnabled(parseNotificationPrefs(userRow.notificationPrefsJson), input.type)
  ) {
    return result;
  }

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
    if (existing) return result;
  }

  const title = renderText(input.titleKey, input.params);
  const text = input.bodyKey ? renderText(input.bodyKey, input.params) : title;

  try {
    if (channels.includes("bell")) {
      await db.insert(notification).values({
        id: randomUUID(),
        userId,
        type: input.type,
        titleKey: input.titleKey,
        paramsJson: JSON.stringify(input.params ?? {}),
        bodyKey: input.bodyKey ?? null,
        href: input.href ?? null,
        dedupeKey: input.dedupeKey ?? null,
        activeDedupeKey: input.dedupeKey ?? null,
        readAt: null,
        createdAt: new Date(),
      });
      result.bell = true;
    }
  } catch (err) {
    if (isUniqueViolation(err)) return result;
    console.warn(err, "Bell notification failed");
  }

  try {
    if (channels.includes("push")) {
      const payload = JSON.stringify({
        title,
        body: text,
        tag: `${input.type}-${input.dedupeKey ?? Date.now()}`,
        data: { url: input.href ?? "/" },
      });
      const delivery = await sendPushToAll(userId, payload);
      result.push = delivery.sent > 0;
    }
  } catch (err) {
    console.warn(err, "Push notification failed");
  }

  try {
    if (channels.includes("shoutrrr") && userRow?.shoutrrrUrl) {
      await sendShoutrrr(userRow.shoutrrrUrl, { title: `HomeHub: ${title}`, message: text });
      result.shoutrrr = true;
    }
  } catch (err) {
    console.warn(err, "Shoutrrr notification failed");
  }

  return result;
}
