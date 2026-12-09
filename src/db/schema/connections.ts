import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { user } from "./auth";

/* ── Подключения к внешним сервисам (секреты шифруются) ── */

export const integrationConnection = sqliteTable(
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
    /** base64( iv || ciphertext || tag ), AES-256-GCM */
    secretBlob: text("secret_blob"),
    extraJson: text("extra_json").notNull().default("{}"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    // Уникальность по URL, а не только по провайдеру: это позволяет завести
    // несколько подключений одного провайдера (например, несколько Docker-хостов).
    uniqueIndex("integration_connection_user_provider_url_unique").on(
      t.userId,
      t.providerKind,
      t.providerId,
      t.baseUrl,
    ),
  ],
);
