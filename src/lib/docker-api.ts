/**
 * HomeHub — server-side Docker Engine API calls through a connection.
 * Used by the `/api/docker` route and the background image check scheduler.
 */

import type { integrationConnection } from "@/db/schema";
import { type AuthType, buildAuth } from "@/lib/connections";
import { decryptSecret } from "@/lib/crypto";
import {
  computeStats,
  type DockerStats,
  normalizeContainer,
  type RawContainer,
} from "@/lib/docker";
import { HttpError, httpRequest } from "@/lib/http";
import { safeJson } from "@/lib/tenant";

type ConnectionRow = typeof integrationConnection.$inferSelect;

const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;

/** A generic Docker API request: injects the connection's authorization. */
export async function dockerRequest<T = unknown>(
  conn: ConnectionRow,
  path: string,
  method: "GET" | "POST" = "GET",
  maxBytes = DEFAULT_MAX_BYTES,
): Promise<T> {
  const secret = conn.secretBlob ? decryptSecret(conn.secretBlob) : null;
  const extra = safeJson(conn.extraJson);
  const target = new URL(path, conn.baseUrl).toString();
  const built = buildAuth(conn.authType as AuthType, secret, extra, target, conn.baseUrl);
  const res = await httpRequest(built.url, {
    method,
    headers: built.headers,
    timeoutMs: 12_000,
    maxBytes,
  });
  if (res.status >= 400) {
    throw new HttpError(res.status === 404 ? 404 : 502, `Docker: HTTP ${res.status}`);
  }
  return (res.text ? JSON.parse(res.text) : null) as T;
}

export async function listContainers(conn: ConnectionRow) {
  const raw = await dockerRequest<RawContainer[]>(conn, "/containers/json?all=1");
  return raw.map(normalizeContainer);
}

export interface ContainerInspect {
  Config?: { Image?: string };
}

export function inspectContainer(conn: ConnectionRow, id: string) {
  return dockerRequest<ContainerInspect>(conn, `/containers/${id}/json`);
}

export async function imageRepoDigests(conn: ConnectionRow, image: string) {
  const info = await dockerRequest<{ RepoDigests?: string[] }>(conn, `/images/${image}/json`);
  return info?.RepoDigests ?? [];
}

export async function containerStats(conn: ConnectionRow, id: string): Promise<DockerStats> {
  const raw = await dockerRequest<Parameters<typeof computeStats>[0]>(
    conn,
    `/containers/${id}/stats?stream=false`,
  );
  return computeStats(raw);
}

export function containerAction(
  conn: ConnectionRow,
  id: string,
  action: "start" | "stop" | "restart",
) {
  return dockerRequest(conn, `/containers/${id}/${action}`, "POST");
}

export function dockerVersion(conn: ConnectionRow) {
  return dockerRequest<{ Version?: string; ApiVersion?: string }>(conn, "/version");
}
