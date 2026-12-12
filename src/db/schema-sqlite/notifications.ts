import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { user } from "./auth";

/* ── Panel notifications (the header bell) ──
 * The title/body are message keys (+ JSON params), rendered in the reader's language;
 * `dedupeKey` collapses repeats while a matching notification is still unread. */

export const notification = sqliteTable(
  "notification",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** What raised it: "image_update", "status_down", … */
    type: text("type").notNull(),
    titleKey: text("title_key").notNull(),
    paramsJson: text("params_json").notNull().default("{}"),
    bodyKey: text("body_key"),
    href: text("href"),
    activeDedupeKey: text("active_dedupe_key"),
    dedupeKey: text("dedupe_key"),
    readAt: integer("read_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    uniqueIndex("notification_active_dedupe_unique").on(t.userId, t.activeDedupeKey),
    index("notification_user_id_idx").on(t.userId),
    index("notification_user_dedupe_idx").on(t.userId, t.dedupeKey),
  ],
);

/** A browser's web-push subscription (as in FinApp): one row per endpoint a user enabled. */
export const pushSubscription = sqliteTable(
  "push_subscription",
  {
    id: text("id").primaryKey(),
    endpoint: text("endpoint").notNull(),
    p256Dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [
    uniqueIndex("push_subscription_endpoint_unique").on(t.endpoint),
    index("push_subscription_user_id_idx").on(t.userId),
    uniqueIndex("push_subscription_user_endpoint_unique").on(t.userId, t.endpoint),
  ],
);

/**
 * A watcher's memory: the last seen snapshot (or latch) under a key, so a source rings on the
 * transition and re-arms when the condition clears — across restarts, not just in-process.
 */
export const notificationState = sqliteTable(
  "notification_state",
  {
    id: text("id").primaryKey(),
    stateKey: text("state_key").notNull(),
    valueJson: text("value_json").notNull().default("{}"),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("notification_state_key_unique").on(t.stateKey)],
);
