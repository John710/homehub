import { z } from "zod";

/**
 * HomeHub environment variable schema. The .env.example file is the source of documentation.
 * `parseEnv` does not throw when APP_ENCRYPTION_KEY is missing:
 * its presence and length are checked by lib/crypto.ts on first use.
 */
/** An optional string where an empty value (the `.env.example` default) means "unset". */
const optionalTrimmed = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || undefined);

const envSchema = z.object({
  BASE_URL: z.string().url().default("http://localhost:3000"),
  // Additional trusted origins for better-auth (comma-separated). BASE_URL is always trusted.
  TRUSTED_ORIGINS: z.string().default(""),
  TRUSTED_PROXIES: z.string().default(""),
  DATABASE_URL: z.string().default("file:./data/homehub.db"),
  DATA_DIR: optionalTrimmed,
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
  OIDC_ISSUER: optionalTrimmed.refine(
    (v) => {
      if (!v) return true;
      try {
        const url = new URL(v);
        return url.protocol === "http:" || url.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "OIDC_ISSUER must be an http(s) URL" },
  ),
  OIDC_CLIENT_ID: optionalTrimmed,
  OIDC_CLIENT_SECRET: optionalTrimmed,
  // Button label on the sign-in screens; the issuer settings above decide
  // whether the button exists at all.
  OIDC_PROVIDER_NAME: optionalTrimmed,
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
const oidcSetCount = [env.OIDC_ISSUER, env.OIDC_CLIENT_ID, env.OIDC_CLIENT_SECRET].filter(
  Boolean,
).length;
if (oidcSetCount !== 0 && oidcSetCount !== 3) {
  throw new Error(
    "[env] OIDC_ISSUER, OIDC_CLIENT_ID and OIDC_CLIENT_SECRET must be set together (or none)",
  );
}

/** Whether the identity provider sign-in is configured. */
export const oidcEnabled = oidcSetCount === 3;

/** The provider name shown on the OIDC button. */
export const oidcProviderName = env.OIDC_PROVIDER_NAME ?? "OIDC";

/** List of allowed hosts/subnets for the SSRF allowlist. */
export const allowedHosts: string[] = env.ALLOWED_HOSTS.split(",")
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean);
