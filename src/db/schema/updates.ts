import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/* ── Кэш проверок обновлений образов (по подключению и контейнеру) ── */

export const imageUpdate = sqliteTable(
  "image_update",
  {
    id: text("id").primaryKey(),
    connectionId: text("connection_id").notNull(),
    containerId: text("container_id").notNull(),
    image: text("image").notNull(),
    updateAvailable: integer("update_available", { mode: "boolean" }).notNull(),
    localDigest: text("local_digest"),
    remoteDigest: text("remote_digest"),
    checkedAt: integer("checked_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("image_update_conn_container_unique").on(t.connectionId, t.containerId)],
);
