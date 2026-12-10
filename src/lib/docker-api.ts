/**
 * HomeHub — server-side Docker Engine API calls through a connection.
 * Used by the `/api/docker` route and the background image check scheduler.
 */

import type { integrationConnection } from "@/db/schema";
import { connectionJson } from "@/lib/connection-http";
import {
  computeStats,
  type DockerStats,
  normalizeContainer,
  type RawContainer,
} from "@/lib/docker";

type ConnectionRow = typeof integrationConnection.$inferSelect;

const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;

/** A generic Docker API request: injects the connection's authorization. */
export function dockerRequest<T = unknown>(
  conn: ConnectionRow,
  path: string,
  method: "GET" | "POST" = "GET",
  maxBytes = DEFAULT_MAX_BYTES,
): Promise<T> {
  return connectionJson<T>(conn, path, method, maxBytes);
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
