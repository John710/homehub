import { sqliteTable, text } from "drizzle-orm/sqlite-core";

/* ── Настройки панели (key-value, значения в JSON) ── */

export const setting = sqliteTable("setting", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull().default("{}"),
});
