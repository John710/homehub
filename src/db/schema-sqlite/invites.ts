import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { user } from "./auth";

/* ── Invite codes ── */

export const invite = sqliteTable(
  "invite",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    email: text("email"),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("user"),
    expiresAt: integer("expires_at", { mode: "timestamp" }),
    usedBy: text("used_by").references(() => user.id),
    usedAt: integer("used_at", { mode: "timestamp" }),
    reservationToken: text("reservation_token"),
    reservedUntil: integer("reserved_until", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("invite_code_unique").on(t.code)],
);
