import { z } from "zod";

/** Authorization methods for external services. */
export const AUTH_TYPES = ["none", "bearer", "apikey_header", "basic", "token_query"] as const;
export type AuthType = (typeof AUTH_TYPES)[number];

// Validation messages are API-internal (English): the UI does not show zod
// issues, it shows its own translated error, so they need no message keys.
const httpUrl = z
  .string()
  .max(191)
  .url("Invalid URL")
  .refine((u) => /^https?:\/\//i.test(u), "Only http/https URLs are allowed");

/** Connection extras. An uploaded icon is a data URL kept in this field; it must stay small. */
const extraSchema = z.record(z.string(), z.unknown()).refine((extra) => {
  const icon = extra.icon;
  return icon === undefined || (typeof icon === "string" && icon.length <= 120_000);
}, "Connection icon is too large");

export const connectionCreateSchema = z.object({
  providerKind: z.enum(["pack", "infra"]),
  providerId: z.string().trim().min(1).max(64),
  baseUrl: httpUrl,
  authType: z.enum(AUTH_TYPES),
  secret: z.string().max(4096).optional(),
  // CrowdSec machine credentials for the unban action (merged into the secret server-side).
  machineId: z.string().trim().max(128).optional(),
  machinePassword: z.string().max(512).optional(),
  extra: extraSchema.default({}),
});

export const connectionUpdateSchema = z.object({
  baseUrl: httpUrl.optional(),
  authType: z.enum(AUTH_TYPES).optional(),
  secret: z.string().max(4096).optional(),
  machineId: z.string().trim().max(128).optional(),
  machinePassword: z.string().max(512).optional(),
  extra: extraSchema.optional(),
});

export type ConnectionCreateInput = z.infer<typeof connectionCreateSchema>;
export type ConnectionUpdateInput = z.infer<typeof connectionUpdateSchema>;

/** A connection in the client-side shape (without the secret). */
export interface ConnectionSummary {
  id: string;
  providerKind: string;
  providerId: string;
  baseUrl: string;
  authType: AuthType;
  extra: Record<string, unknown>;
  hasSecret: boolean;
}

/** Whether the target origin and the connection's base URL match (protocol+host+port). */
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
 * Builds headers/URL with the connection's authorization.
 * The secret is applied only if the target matches baseUrl by origin —
 * this prevents leaking credentials to an arbitrary host.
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
