import { mysqlTable, text, varchar } from "drizzle-orm/mysql-core";

/* ── Panel settings (key-value, values in JSON) ── */

export const setting = mysqlTable("setting", {
  key: varchar("key", { length: 191 }).primaryKey(),
  valueJson: text("value_json").notNull().default("{}"),
});
