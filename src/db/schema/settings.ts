import { sqliteTable, text } from "drizzle-orm/sqlite-core";

/* ── Panel settings (key-value, values in JSON) ── */

export const setting = sqliteTable("setting", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull().default("{}"),
});
