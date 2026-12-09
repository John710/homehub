import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { user } from "./auth";

/* ── Коды приглашений ── */

export const invite = sqliteTable(
  "invite",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("user"),
    expiresAt: integer("expires_at", { mode: "timestamp" }),
    usedBy: text("used_by").references(() => user.id),
    usedAt: integer("used_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("invite_code_unique").on(t.code)],
);
