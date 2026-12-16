import { pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { user } from "./auth";

/* ── Connections to external services (secrets are encrypted) ── */

export const integrationConnection = pgTable(
  "integration_connection",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** 'pack' | 'infra' */
    providerKind: text("provider_kind").notNull(),
    providerId: text("provider_id").notNull(),
    baseUrl: text("base_url").notNull(),
    /** 'bearer' | 'apikey_header' | 'basic' | 'token_query' | 'none' */
    authType: text("auth_type").notNull(),
    /** Versioned suite-secret envelope; legacy base64 AES-256-GCM blobs remain readable. */
    secretBlob: text("secret_blob"),
    extraJson: text("extra_json").notNull().default("{}"),
    createdAt: timestamp("created_at").notNull(),
    updatedAt: timestamp("updated_at").notNull(),
  },
  (t) => [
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
