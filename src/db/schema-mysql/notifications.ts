import { datetime, index, mysqlTable, text, uniqueIndex, varchar } from "drizzle-orm/mysql-core";
import { user } from "./auth";

/* ── Panel notifications (the header bell) ──
 * The title/body are message keys (+ JSON params), rendered in the reader's language;
 * `dedupeKey` collapses repeats while a matching notification is still unread. */

export const notification = mysqlTable(
  "notification",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    userId: varchar("user_id", { length: 64 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** What raised it: "image_update", "status_down", … */
    type: text("type").notNull(),
    titleKey: text("title_key").notNull(),
    paramsJson: text("params_json").notNull().default("{}"),
    bodyKey: text("body_key"),
    href: text("href"),
    activeDedupeKey: varchar("active_dedupe_key", { length: 191 }),
    dedupeKey: varchar("dedupe_key", { length: 191 }),
    readAt: datetime("read_at", { mode: "date" }),
    createdAt: datetime("created_at", { mode: "date" }).notNull(),
  },
  (t) => [
    uniqueIndex("notification_active_dedupe_unique").on(t.userId, t.activeDedupeKey),
    index("notification_user_id_idx").on(t.userId),
    index("notification_user_dedupe_idx").on(t.userId, t.dedupeKey),
  ],
);

/** A browser's web-push subscription (as in FinApp): one row per endpoint a user enabled. */
export const pushSubscription = mysqlTable(
  "push_subscription",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    endpoint: varchar("endpoint", { length: 768 }).notNull(),
    p256Dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: datetime("created_at", { mode: "date" }).notNull(),
    userId: varchar("user_id", { length: 64 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [
    uniqueIndex("push_subscription_endpoint_unique").on(t.endpoint),
    index("push_subscription_user_id_idx").on(t.userId),
  ],
);

/**
 * A watcher's memory: the last seen snapshot (or latch) under a key, so a source rings on the
 * transition and re-arms when the condition clears — across restarts, not just in-process.
 * The key is an indexed string, so it stays short (ids and entity ids, never raw URLs).
 */
export const notificationState = mysqlTable(
  "notification_state",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    stateKey: varchar("state_key", { length: 191 }).notNull(),
    valueJson: text("value_json").notNull(),
    updatedAt: datetime("updated_at", { mode: "date" }).notNull(),
  },
  (t) => [uniqueIndex("notification_state_key_unique").on(t.stateKey)],
);
