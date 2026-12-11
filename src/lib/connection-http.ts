/**
 * HomeHub — a request to a connection's service, with its authorization applied.
 *
 * Shared by the Docker client (lib/docker-api.ts), the remote host metrics (lib/host-metrics.ts)
 * and the Home Assistant routes: the connection secret is decrypted, injected for the connection's
 * own origin only (lib/connections) and (for the JSON helper) the response body is parsed as JSON.
 */

import type { integrationConnection } from "@/db/schema";
import { type AuthType, buildAuth } from "@/lib/connections";
import { decryptSecret } from "@/lib/crypto";
import { HttpError, type HttpResponse, httpRequest } from "@/lib/http";
import { safeJson } from "@/lib/tenant";

type ConnectionRow = typeof integrationConnection.$inferSelect;

/** A raw request to the service behind a connection: the full response, body bytes included. */
export async function connectionRaw(
  conn: ConnectionRow,
  path: string,
  method: "GET" | "POST" = "GET",
  maxBytes = 2 * 1024 * 1024,
  body?: string,
): Promise<HttpResponse> {
  const secret = conn.secretBlob ? decryptSecret(conn.secretBlob) : null;
  const extra = safeJson(conn.extraJson);
  const target = new URL(path, conn.baseUrl).toString();
  const built = buildAuth(conn.authType as AuthType, secret, extra, target, conn.baseUrl);
  const headers = body ? { ...built.headers, "content-type": "application/json" } : built.headers;
  return httpRequest(built.url, {
    method,
    headers,
    body,
    timeoutMs: 12_000,
    maxBytes,
    // Per-connection opt-in for services with self-signed certificates (a router, a panel).
    insecureTls: extra.allowInsecureTls === true,
  });
}

/** A generic JSON request to the service behind a connection. */
export async function connectionJson<T = unknown>(
  conn: ConnectionRow,
  path: string,
  method: "GET" | "POST" = "GET",
  maxBytes = 2 * 1024 * 1024,
  body?: string,
): Promise<T> {
  const res = await connectionRaw(conn, path, method, maxBytes, body);
  if (res.status >= 400) {
    throw new HttpError(res.status === 404 ? 404 : 502, `HTTP ${res.status}`);
  }
  return (res.text ? JSON.parse(res.text) : null) as T;
}
