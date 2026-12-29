import { pgTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/pg-core";
import { user } from "./auth";

/* ── Invite codes ── */

export const invite = pgTable(
  "invite",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    email: varchar("email", { length: 254 }),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("user"),
    expiresAt: timestamp("expires_at"),
    usedBy: text("used_by").references(() => user.id),
    usedAt: timestamp("used_at"),
    reservationToken: text("reservation_token"),
    reservedUntil: timestamp("reserved_until"),
    createdAt: timestamp("created_at").notNull(),
  },
  (t) => [uniqueIndex("invite_code_unique").on(t.code)],
);
