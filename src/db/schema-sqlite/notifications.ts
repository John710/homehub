import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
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
    dedupeKey: text("dedupe_key"),
    readAt: integer("read_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    index("notification_user_id_idx").on(t.userId),
    index("notification_user_dedupe_idx").on(t.userId, t.dedupeKey),
  ],
);
