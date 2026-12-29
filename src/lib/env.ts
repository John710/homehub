import { z } from "zod";
import { oidcConfigured, optionalHttpUrl, optionalTrimmed } from "./env-parsers.mjs";

/**
 * HomeHub environment variable schema. The .env.example file is the source of documentation.
 * `parseEnv` does not throw when APP_ENCRYPTION_KEY is missing:
 * its presence and length are checked by lib/crypto.ts on first use.
 */
/** An optional string where an empty value (the `.env.example` default) means "unset". */
const optionalString = z.string().optional().transform(optionalTrimmed);

const envSchema = z.object({
  BASE_URL: z.string().url().default("http://localhost:3000"),
  // Additional trusted origins for better-auth (comma-separated). BASE_URL is always trusted.
  TRUSTED_ORIGINS: z.string().default(""),
  TRUSTED_PROXIES: z.string().default(""),
  AUTH_SMTP_URL: z
    .string()
    .url()
    .regex(/^smtps?:\/\//)
    .or(z.literal(""))
    .optional(),
  AUTH_SMTP_FROM: z.string().optional(),
  DATABASE_URL: z.string().default("file:./data/homehub.db"),
  DATA_DIR: optionalString,
  // Preserve the existing raw base64 key. Validation belongs to the crypto adapter.
  APP_ENCRYPTION_KEY: z.string().optional(),
  // Without a value the app must not start: a default would mean
  // a publicly known session signing secret in production.
  AUTH_SECRET: z
    .string({ error: "AUTH_SECRET is required: openssl rand -base64 32" })
    .min(32, "AUTH_SECRET must be at least 32 characters: openssl rand -base64 32"),
  ALLOW_PRIVATE_NETWORKS: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  ALLOWED_HOSTS: z.string().default(""),
  OUTBOUND_PROXY_URL: z.string().optional(),
  // The issuer base URL of the identity provider; the discovery document URL
  // is derived from it (lib/oidc.ts). All three OIDC values are set together
  // or not at all — checked below, so a half-configured provider fails loudly
  // instead of silently leaving the sign-in button missing.
  OIDC_ISSUER: z
    .string()
    .optional()
    .transform((value) => optionalHttpUrl(value, "OIDC_ISSUER")),
  OIDC_CLIENT_ID: optionalString,
  OIDC_CLIENT_SECRET: optionalString,
  // Button label on the sign-in screens; the issuer settings above decide
  // whether the button exists at all.
  OIDC_PROVIDER_NAME: optionalString,
  TZ: z.string().default("Europe/Moscow"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // We print only the first error, so as not to expose variable values.
  const issue = parsed.error.issues[0];
  throw new Error(
    `[env] Invalid environment variable: ${issue?.path.join(".")} — ${issue?.message}`,
  );
}

export const env = parsed.data;

/** OIDC is on only when the whole trio is set; a partial set is a misconfiguration. */
/** Whether the identity provider sign-in is configured. */
export const oidcEnabled = oidcConfigured(env);

/** The provider name shown on the OIDC button. */
export const oidcProviderName = env.OIDC_PROVIDER_NAME ?? "OIDC";

/** List of allowed hosts/subnets for the SSRF allowlist. */
export const allowedHosts: string[] = env.ALLOWED_HOSTS.split(",")
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean);
