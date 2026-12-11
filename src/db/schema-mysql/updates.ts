import { boolean, datetime, mysqlTable, text, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

/* ── Image update check cache (by connection and container) ── */

export const imageUpdate = mysqlTable(
  "image_update",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    connectionId: varchar("connection_id", { length: 64 }).notNull(),
    containerId: varchar("container_id", { length: 191 }).notNull(),
    image: text("image").notNull(),
    updateAvailable: boolean("update_available").notNull(),
    localDigest: text("local_digest"),
    remoteDigest: text("remote_digest"),
    checkedAt: datetime("checked_at", { mode: "date" }).notNull(),
  },
  (t) => [uniqueIndex("image_update_conn_container_unique").on(t.connectionId, t.containerId)],
);
