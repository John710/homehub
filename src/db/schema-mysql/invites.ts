import { datetime, mysqlTable, uniqueIndex, varchar } from "drizzle-orm/mysql-core";
import { user } from "./auth";

/* ── Invite codes ── */

export const invite = mysqlTable(
  "invite",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    code: varchar("code", { length: 191 }).notNull(),
    email: varchar("email", { length: 254 }),
    createdBy: varchar("created_by", { length: 64 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 191 }).notNull().default("user"),
    expiresAt: datetime("expires_at", { mode: "date" }),
    usedBy: varchar("used_by", { length: 64 }).references(() => user.id),
    usedAt: datetime("used_at", { mode: "date" }),
    reservationToken: varchar("reservation_token", { length: 64 }),
    reservedUntil: datetime("reserved_until", { mode: "date" }),
    createdAt: datetime("created_at", { mode: "date" }).notNull(),
  },
  (t) => [uniqueIndex("invite_code_unique").on(t.code)],
);
