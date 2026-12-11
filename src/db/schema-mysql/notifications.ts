import { datetime, index, mysqlTable, text, varchar } from "drizzle-orm/mysql-core";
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
    dedupeKey: varchar("dedupe_key", { length: 191 }),
    readAt: datetime("read_at", { mode: "date" }),
    createdAt: datetime("created_at", { mode: "date" }).notNull(),
  },
  (t) => [
    index("notification_user_id_idx").on(t.userId),
    index("notification_user_dedupe_idx").on(t.userId, t.dedupeKey),
  ],
);
