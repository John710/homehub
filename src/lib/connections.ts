import { z } from "zod";

/** Способы авторизации во внешних сервисах. */
export const AUTH_TYPES = ["none", "bearer", "apikey_header", "basic", "token_query"] as const;
export type AuthType = (typeof AUTH_TYPES)[number];

const httpUrl = z
  .string()
  .url("Некорректный URL")
  .refine((u) => /^https?:\/\//i.test(u), "Разрешены только http/https");

export const connectionCreateSchema = z.object({
  providerKind: z.enum(["pack", "infra", "generic"]),
  providerId: z.string().trim().min(1).max(64),
  baseUrl: httpUrl,
  authType: z.enum(AUTH_TYPES),
  secret: z.string().max(4096).optional(),
  extra: z.record(z.string(), z.unknown()).default({}),
});

export const connectionUpdateSchema = z.object({
  baseUrl: httpUrl.optional(),
  authType: z.enum(AUTH_TYPES).optional(),
  secret: z.string().max(4096).optional(),
  extra: z.record(z.string(), z.unknown()).optional(),
});

export type ConnectionCreateInput = z.infer<typeof connectionCreateSchema>;
export type ConnectionUpdateInput = z.infer<typeof connectionUpdateSchema>;

/** Подключение в форме для клиента (без секрета). */
export interface ConnectionSummary {
  id: string;
  providerKind: string;
  providerId: string;
  baseUrl: string;
  authType: AuthType;
  extra: Record<string, unknown>;
  hasSecret: boolean;
}

/** Совпадают ли origin цели и базового URL подключения (protocol+host+port). */
export function sameOrigin(targetUrl: string, baseUrl: string): boolean {
  try {
    const a = new URL(targetUrl);
    const b = new URL(baseUrl);
    return a.protocol === b.protocol && a.host === b.host;
  } catch {
    return false;
  }
}

/**
 * Строит заголовки/URL с авторизацией подключения.
 * Секрет применяется только если цель совпадает по origin с baseUrl —
 * это не даёт увести учётные данные на произвольный хост.
 */
export function buildAuth(
  authType: AuthType,
  secret: string | null,
  extra: Record<string, unknown>,
  targetUrl: string,
  baseUrl: string,
): { headers: Record<string, string>; url: string } {
  const target = new URL(targetUrl);
  const headers: Record<string, string> = {};
  const unsafe = new URL(targetUrl);
  let url = target.toString();
  if (!secret || authType === "none" || !sameOrigin(targetUrl, baseUrl)) {
    return { headers, url };
  }

  switch (authType) {
    case "bearer":
      headers.Authorization = `Bearer ${secret}`;
      break;
    case "apikey_header": {
      const name = nonEmptyString(extra.headerName) ?? "X-API-Key";
      headers[name] = secret;
      break;
    }
    case "basic": {
      const user = typeof extra.username === "string" ? extra.username : "";
      headers.Authorization = `Basic ${Buffer.from(`${user}:${secret}`).toString("base64")}`;
      break;
    }
    case "token_query": {
      const name = nonEmptyString(extra.paramName) ?? "token";
      unsafe.searchParams.set(name, secret);
      url = unsafe.toString();
      break;
    }
  }
  return { headers, url };
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}
