import { boolean, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

/* ── Image update check cache (by connection and container) ── */

export const imageUpdate = pgTable(
  "image_update",
  {
    id: text("id").primaryKey(),
    connectionId: text("connection_id").notNull(),
    containerId: text("container_id").notNull(),
    image: text("image").notNull(),
    updateAvailable: boolean("update_available").notNull(),
    localDigest: text("local_digest"),
    remoteDigest: text("remote_digest"),
    checkedAt: timestamp("checked_at").notNull(),
  },
  (t) => [uniqueIndex("image_update_conn_container_unique").on(t.connectionId, t.containerId)],
);
