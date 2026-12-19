import {
  boolean,
  datetime,
  index,
  int,
  mysqlTable,
  text,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

/* ── better-auth core tables (model: user, session, account, verification, twoFactor) ──

   MySQL notes: TEXT columns cannot be indexed without a prefix length, so
   ids and other indexed strings are varchar — ids are short generated tokens,
   64 chars is comfortable headroom, emails/tokens get 191 (utf8mb4-safe). */

export const user = mysqlTable(
  "user",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    name: text("name").notNull(),
    locale: varchar("locale", { length: 64 }),
    username: varchar("username", { length: 64 }),
    displayUsername: varchar("display_username", { length: 64 }),
    email: varchar("email", { length: 191 }).notNull(),
    emailVerified: boolean("email_verified").notNull().default(false),
    twoFactorEnabled: boolean("two_factor_enabled").default(false),
    image: text("image"),
    createdAt: datetime("created_at", { mode: "date" }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date" }).notNull(),
    bootstrapKey: varchar("bootstrap_key", { length: 64 }),
    role: text("role").default("user"),
    banned: boolean("banned"),
    banReason: text("ban_reason"),
    banExpires: datetime("ban_expires", { mode: "date" }),
    /** Web-push VAPID keys (the private one encrypted), as in FinApp. */
    vapidPublicKey: text("vapid_public_key"),
    vapidPrivateKey: text("vapid_private_key"),
    vapidSubject: varchar("vapid_subject", { length: 255 }),
    /** Encrypted shoutrrr service URL(s) for external notifications, as in FinApp. */
    shoutrrrUrl: text("shoutrrr_url"),
    /** Per-source notification switches (JSON type→bool; absent means on — lib/notify-types). */
    notificationPrefsJson: text("notification_prefs_json"),
  },
  (t) => [
    uniqueIndex("user_email_unique").on(t.email),
    uniqueIndex("user_username_unique").on(t.username),
    uniqueIndex("user_bootstrap_unique").on(t.bootstrapKey),
  ],
);

export const session = mysqlTable(
  "session",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    expiresAt: datetime("expires_at", { mode: "date" }).notNull(),
    token: varchar("token", { length: 191 }).notNull(),
    createdAt: datetime("created_at", { mode: "date" }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date" }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: varchar("user_id", { length: 64 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [
    uniqueIndex("session_token_unique").on(t.token),
    index("session_user_id_idx").on(t.userId),
  ],
);

export const account = mysqlTable(
  "account",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: varchar("user_id", { length: 64 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: datetime("access_token_expires_at", { mode: "date" }),
    refreshTokenExpiresAt: datetime("refresh_token_expires_at", { mode: "date" }),
    scope: text("scope"),
    password: text("password"),
    createdAt: datetime("created_at", { mode: "date" }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date" }).notNull(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

export const twoFactor = mysqlTable(
  "two_factor",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    // Indexed, so varchar (191 max for utf8mb4) instead of text; the encrypted
    // secret stays well below that.
    secret: varchar("secret", { length: 191 }).notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: varchar("user_id", { length: 64 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    verified: boolean("verified").default(true),
    failedVerificationCount: int("failed_verification_count").default(0),
    lockedUntil: datetime("locked_until", { mode: "date" }),
  },
  (t) => [index("twoFactor_secret_idx").on(t.secret), index("twoFactor_userId_idx").on(t.userId)],
);

export const verification = mysqlTable("verification", {
  id: varchar("id", { length: 64 }).primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: datetime("expires_at", { mode: "date" }).notNull(),
  createdAt: datetime("created_at", { mode: "date" }),
  updatedAt: datetime("updated_at", { mode: "date" }),
});
