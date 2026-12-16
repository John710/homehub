/**
 * HomeHub — the notification watchers' persistent memory (notification_state rows).
 *
 * Each watcher keeps its last snapshot or latch under a short key here, so a source rings on
 * the transition — container was running, now it is not; disk crossed 90% — and re-arms when
 * the condition clears, even across restarts. Values are small JSON documents; keys are
 * built from ids and entity ids only (never raw URLs), keeping them `varchar(191)`-safe
 * on MySQL. Reads/writes are plain awaited builder calls, like everywhere else.
 */

import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { notificationState } from "@/db/schema";
import { isUniqueViolation } from "@/lib/sql-errors";
import { stateKey } from "@/lib/state-key";

/** The stored value under `key`, or null when the watcher has never run for it. */
export async function getNotifyState<T = Record<string, unknown>>(key: string): Promise<T | null> {
  key = stateKey(key);
  const [row] = await db
    .select({ valueJson: notificationState.valueJson })
    .from(notificationState)
    .where(eq(notificationState.stateKey, key))
    .limit(1);
  if (!row) return null;
  try {
    return JSON.parse(row.valueJson) as T;
  } catch {
    return null;
  }
}

/** Stores (or replaces) the watcher snapshot under `key`. */
export async function setNotifyState(key: string, value: unknown): Promise<void> {
  key = stateKey(key);
  const values = {
    stateKey: key,
    valueJson: JSON.stringify(value ?? {}),
    updatedAt: new Date(),
  };
  try {
    await db.insert(notificationState).values({ id: randomUUID(), ...values });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    await db.update(notificationState).set(values).where(eq(notificationState.stateKey, key));
  }
}

/** Forgets a key (a widget or entity the watcher no longer tracks). */
export async function deleteNotifyState(key: string): Promise<void> {
  key = stateKey(key);
  await db.delete(notificationState).where(eq(notificationState.stateKey, key));
}
