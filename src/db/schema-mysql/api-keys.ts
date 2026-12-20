import { datetime, index, mysqlTable, uniqueIndex, varchar } from "drizzle-orm/mysql-core";
import { user } from "./auth";
export const apiKey = mysqlTable(
  "api_key",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    userId: varchar("user_id", { length: 64 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 191 }).notNull(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull(),
    last4: varchar("last4", { length: 4 }).notNull(),
    createdAt: datetime("created_at").notNull(),
    lastUsedAt: datetime("last_used_at"),
  },
  (t) => [
    uniqueIndex("api_key_token_hash_unique").on(t.tokenHash),
    index("api_key_user_idx").on(t.userId),
  ],
);
