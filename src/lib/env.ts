import { z } from "zod";

/**
 * HomeHub environment variable schema. The .env.example file is the source of documentation.
 * `parseEnv` does not throw when APP_ENCRYPTION_KEY is missing:
 * its presence and length are checked by lib/crypto.ts on first use.
 */
const envSchema = z.object({
  BASE_URL: z.string().url().default("http://localhost:3000"),
  // Additional trusted origins for better-auth (comma-separated). BASE_URL is always trusted.
  TRUSTED_ORIGINS: z.string().default(""),
  DATABASE_URL: z.string().default("file:./data/homehub.db"),
  // Without a value the app must not start: a default would mean
  // a publicly known session signing secret in production.
  AUTH_SECRET: z
    .string({ error: "AUTH_SECRET обязателен: openssl rand -base64 32" })
    .min(32, "AUTH_SECRET должен быть не короче 32 символов: openssl rand -base64 32"),
  REGISTRATION_MODE: z.enum(["open", "invite", "closed"]).default("invite"),
  ALLOW_PRIVATE_NETWORKS: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  ALLOWED_HOSTS: z.string().default(""),
  OUTBOUND_PROXY_URL: z.string().optional(),
  OIDC_ISSUER: z.string().optional(),
  OIDC_CLIENT_ID: z.string().optional(),
  OIDC_CLIENT_SECRET: z.string().optional(),
  TZ: z.string().default("Europe/Moscow"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // We print only the first error, so as not to expose variable values.
  const issue = parsed.error.issues[0];
  throw new Error(
    `[env] Некорректная переменная окружения: ${issue?.path.join(".")} — ${issue?.message}`,
  );
}

export const env = parsed.data;

/** List of allowed hosts/subnets for the SSRF allowlist. */
export const allowedHosts: string[] = env.ALLOWED_HOSTS.split(",")
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean);
