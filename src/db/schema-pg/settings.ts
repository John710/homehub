import { pgTable, text } from "drizzle-orm/pg-core";

/* ── Panel settings (key-value, values in JSON) ── */

export const setting = pgTable("setting", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull().default("{}"),
});
