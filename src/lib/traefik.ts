/**
 * HomeHub — the Traefik dashboard API client for the widget.
 *
 * Reads /api/version, /api/http/routers and /api/http/services from the connection's base
 * URL (the dashboard/API port as the owner exposes it). The API is normally unauthenticated
 * on a trusted network; representations are normalized defensively across versions.
 */

import type { integrationConnection } from "@/db/schema";
import { type AuthType, buildAuth } from "@/lib/connections";
import { decryptSecret } from "@/lib/crypto";
import { httpRequest } from "@/lib/http";
import { safeJson } from "@/lib/tenant";

type ConnectionRow = typeof integrationConnection.$inferSelect;

export interface TraefikRouter {
  name: string;
  status: string;
  entryPoints: string[];
  service: string;
  tls: boolean;
  error: string;
}

export interface TraefikService {
  name: string;
  status: string;
  serversUp: number;
  serversTotal: number;
}

export interface TraefikState {
  version: string;
  routers: TraefikRouter[];
  services: TraefikService[];
}

function recordOf(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function strOf(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value) return value;
  }
  return "";
}

/** Pure: /api/http/routers representations. */
export function normalizeTraefikRouters(raw: unknown): TraefikRouter[] {
  if (!Array.isArray(raw)) return [];
  const out: TraefikRouter[] = [];
  for (const entry of raw) {
    const row = recordOf(entry);
    const name = strOf(row, "name");
    if (!name) continue;
    const entryPoints = Array.isArray(row.entryPoints)
      ? row.entryPoints.filter((p): p is string => typeof p === "string")
      : [];
    out.push({
      name,
      status: strOf(row, "status"),
      entryPoints,
      service: strOf(row, "service"),
      tls: row.tls !== null && typeof row.tls === "object",
      error: strOf(row, "error"),
    });
  }
  return out;
}

/** Pure: /api/http/services representations with their per-server health map. */
export function normalizeTraefikServices(raw: unknown): TraefikService[] {
  if (!Array.isArray(raw)) return [];
  const out: TraefikService[] = [];
  for (const entry of raw) {
    const row = recordOf(entry);
    const name = strOf(row, "name");
    if (!name) continue;
    const serverStatus = recordOf(row.serverStatus);
    const values = Object.values(serverStatus).filter((v): v is string => typeof v === "string");
    out.push({
      name,
      status: strOf(row, "status"),
      // Traefik spells the health values upper-case ("UP"/"DOWN").
      serversUp: values.filter((v) => v.trim().toUpperCase() === "UP").length,
      serversTotal: values.length,
    });
  }
  return out;
}

function target(conn: ConnectionRow, path: string): string {
  const url = new URL(conn.baseUrl);
  const basePath = url.pathname.replace(/\/$/, "");
  url.pathname = `${basePath}${path}`;
  url.search = "";
  return url.toString();
}

async function getJson(conn: ConnectionRow, path: string): Promise<unknown> {
  const extra = safeJson(conn.extraJson);
  const built = buildAuth(
    conn.authType as AuthType,
    conn.secretBlob ? decryptSecret(conn.secretBlob) : null,
    extra,
    target(conn, path),
    conn.baseUrl,
  );
  const res = await httpRequest(built.url, {
    headers: built.headers,
    timeoutMs: 10000,
    maxBytes: 4 * 1024 * 1024,
    insecureTls: extra.allowInsecureTls === true,
  });
  if (res.status >= 400) {
    throw new Error(`Traefik HTTP ${res.status} ${path}`);
  }
  return (JSON.parse(res.text || "null") as unknown) ?? null;
}

/** Version, routers and services in one round of reads. */
export async function fetchTraefik(conn: ConnectionRow): Promise<TraefikState> {
  const [versionRaw, routersRaw, servicesRaw] = await Promise.all([
    getJson(conn, "/api/version"),
    getJson(conn, "/api/http/routers"),
    getJson(conn, "/api/http/services"),
  ]);
  return {
    version: strOf(recordOf(versionRaw), "version", "Version"),
    routers: normalizeTraefikRouters(routersRaw),
    services: normalizeTraefikServices(servicesRaw),
  };
}
