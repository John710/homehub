import { z } from "zod";

/**
 * Схема переменных окружения HomeHub. Файл .env.example — источник документации.
 * `parseEnv` не выбрасывает ошибку при отсутствии APP_ENCRYPTION_KEY:
 * его наличие и длину проверяет lib/crypto.ts при первом использовании.
 */
const envSchema = z.object({
  BASE_URL: z.string().url().default("http://localhost:3000"),
  // Дополнительные trusted origin для better-auth (через запятую). BASE_URL доверенный всегда.
  TRUSTED_ORIGINS: z.string().default(""),
  DATABASE_URL: z.string().default("file:./data/homehub.db"),
  // Без значения приложение не должно стартовать: дефолт означал бы
  // публично известный секрет подписи сессий в проде.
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
  // Печатаем только первую ошибку, чтобы не раскрывать значения переменных.
  const issue = parsed.error.issues[0];
  throw new Error(
    `[env] Некорректная переменная окружения: ${issue?.path.join(".")} — ${issue?.message}`,
  );
}

export const env = parsed.data;

/** Список разрешённых хостов/подсетей для SSRF allowlist. */
export const allowedHosts: string[] = env.ALLOWED_HOSTS.split(",")
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean);
