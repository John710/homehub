/**
 * HomeHub — the Zerobyte client for the widget.
 *
 * Zerobyte's panel session is a cookie (password sign-in can be disabled on the instance),
 * so the connection secret is the session cookie value copied from the signed-in browser
 * (sent verbatim when it already carries "=", else as the session cookie). Reads the
 * repositories and recent backups of /api/v1.
 */

import type { integrationConnection } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { httpRequest } from "@/lib/http";

type ConnectionRow = typeof integrationConnection.$inferSelect;

export interface ZerobyteRepository {
  id: string;
  name: string;
  backend: string;
}

export interface ZerobyteBackup {
  id: string;
  repositoryId: string;
  status: string;
  createdAt: string;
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

function listOf(raw: unknown, ...keys: string[]): unknown[] {
  if (Array.isArray(raw)) return raw;
  const root = recordOf(raw);
  for (const key of keys) {
    if (Array.isArray(root[key])) return root[key] as unknown[];
  }
  return [];
}

/** Pure: GET /api/v1/repositories answer (array or wrapped). */
export function normalizeRepositories(raw: unknown): ZerobyteRepository[] {
  const out: ZerobyteRepository[] = [];
  for (const entry of listOf(raw, "repositories", "data", "items")) {
    const row = recordOf(entry);
    const id = strOf(row, "id", "shortId");
    if (!id) continue;
    out.push({
      id,
      name: strOf(row, "name", "title") || id,
      backend: strOf(row, "backend", "type"),
    });
  }
  return out;
}

/** Pure: GET /api/v1/backups answer (array or wrapped), newest first by createdAt text. */
export function normalizeBackups(raw: unknown): ZerobyteBackup[] {
  const out: ZerobyteBackup[] = [];
  for (const entry of listOf(raw, "backups", "data", "items")) {
    const row = recordOf(entry);
    const id = strOf(row, "id", "shortId", "snapshotId");
    if (!id) continue;
    out.push({
      id,
      repositoryId: strOf(row, "repositoryId", "repository_id", "repository"),
      status: strOf(row, "status", "state"),
      createdAt: strOf(row, "createdAt", "created_at", "startedAt", "time"),
    });
  }
  out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return out.slice(0, 50);
}

function target(conn: ConnectionRow, path: string): string {
  const url = new URL(conn.baseUrl);
  const basePath = url.pathname.replace(/\/$/, "");
  url.pathname = `${basePath}${path}`;
  url.search = "";
  return url.toString();
}

function extraOf(conn: ConnectionRow): Record<string, unknown> {
  try {
    return recordOf(JSON.parse(conn.extraJson || "{}") as unknown);
  } catch {
    return {};
  }
}

/** Repositories with their recent backups. */
export async function fetchZerobyte(conn: ConnectionRow): Promise<{
  repositories: ZerobyteRepository[];
  backups: ZerobyteBackup[];
}> {
  const secret = conn.secretBlob ? decryptSecret(conn.secretBlob) : "";
  if (!secret) throw new Error("Zerobyte connection has no secret");
  const cookie = secret.includes("=") ? secret : `better-auth.session_token=${secret}`;
  const extra = extraOf(conn);
  const get = async (path: string): Promise<unknown> => {
    const res = await httpRequest(target(conn, path), {
      headers: { cookie },
      timeoutMs: 10000,
      maxBytes: 4 * 1024 * 1024,
      insecureTls: extra.allowInsecureTls === true,
    });
    if (res.status >= 400) {
      throw new Error(`Zerobyte HTTP ${res.status} ${path}`);
    }
    return JSON.parse(res.text || "null") as unknown;
  };
  const [reposRaw, backupsRaw] = await Promise.all([
    get("/api/v1/repositories"),
    get("/api/v1/backups").catch(() => []),
  ]);
  return {
    repositories: normalizeRepositories(reposRaw),
    backups: normalizeBackups(backupsRaw),
  };
}
