import { datetime, index, mysqlTable, text, uniqueIndex, varchar } from "drizzle-orm/mysql-core";
import { user } from "./auth";

/* ── Connections to external services (secrets are encrypted) ── */

export const integrationConnection = mysqlTable(
  "integration_connection",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    userId: varchar("user_id", { length: 64 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** 'pack' | 'infra' */
    providerKind: varchar("provider_kind", { length: 64 }).notNull(),
    providerId: varchar("provider_id", { length: 191 }).notNull(),
    baseUrl: varchar("base_url", { length: 191 }).notNull(),
    /** 'bearer' | 'apikey_header' | 'basic' | 'token_query' | 'none' */
    authType: text("auth_type").notNull(),
    /** Versioned suite-secret envelope; legacy base64 AES-256-GCM blobs remain readable. */
    secretBlob: text("secret_blob"),
    extraJson: text("extra_json").notNull().default("{}"),
    createdAt: datetime("created_at", { mode: "date" }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date" }).notNull(),
  },
  (t) => [
    // The plain user_id index supports the FK (MySQL would otherwise lean on
    // the unique index below and refuse to drop it in the 0001 migration).
    index("integration_connection_user_id_idx").on(t.userId),
    // Uniqueness by URL, not just by provider: this allows creating
    // several connections of one provider (for example, several Docker hosts).
    uniqueIndex("integration_connection_user_provider_url_unique").on(
      t.userId,
      t.providerKind,
      t.providerId,
      t.baseUrl,
    ),
  ],
);
