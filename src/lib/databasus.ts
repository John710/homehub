/**
 * HomeHub — the Databasus client for the widget.
 *
 * Auth is the panel's session: either a sign-in with email:password against
 * POST /api/v1/sessions (the databasus_session cookie is then replayed from memory), or a
 * pasted session value sent as both the cookie and a Bearer token. Reads the database list
 * and logical backups, newest first.
 */

import type { integrationConnection } from "@/db/schema";
import { connectionCacheKey } from "@/lib/connection-cache-key";
import { decryptSecret } from "@/lib/crypto";
import { httpRequest } from "@/lib/http";

type ConnectionRow = typeof integrationConnection.$inferSelect;

export interface DatabasusDatabase {
  id: string;
  name: string;
}

export interface DatabasusBackup {
  id: string;
  databaseId: string;
  status: string;
  sizeMb: number | null;
  durationMs: number | null;
  verificationStatus: string;
  createdAt: string;
  failMessage: string;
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

function numOf(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Pure: GET /api/v1/workspaces answer ({items: [...]}). */
export function normalizeWorkspaces(raw: unknown): DatabasusDatabase[] {
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(recordOf(raw).items)
      ? (recordOf(raw).items as unknown[])
      : [];
  const out: DatabasusDatabase[] = [];
  const seen = new Set<string>();
  for (const entry of list) {
    const row = recordOf(entry);
    const id = strOf(row, "id");
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: strOf(row, "name") || id });
  }
  return out;
}

/** Pure: GET /api/v1/databases?workspaceId=… answer ({items: [...]}). */
export function normalizeDatabases(raw: unknown): DatabasusDatabase[] {
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(recordOf(raw).items)
      ? (recordOf(raw).items as unknown[])
      : Array.isArray(recordOf(raw).databases)
        ? (recordOf(raw).databases as unknown[])
        : Array.isArray(recordOf(raw).data)
          ? (recordOf(raw).data as unknown[])
          : [];
  const out: DatabasusDatabase[] = [];
  const seen = new Set<string>();
  for (const entry of list) {
    const row = recordOf(entry);
    const id = strOf(row, "id");
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: strOf(row, "name", "databaseName", "title") || id });
  }
  return out;
}

/** Pure: GET /api/v1/logical-backups?databaseId=… answer ({items: [...]}), newest first. */
export function normalizeLogicalBackups(raw: unknown, limit = 50): DatabasusBackup[] {
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(recordOf(raw).items)
      ? (recordOf(raw).items as unknown[])
      : Array.isArray(recordOf(raw).backups)
        ? (recordOf(raw).backups as unknown[])
        : Array.isArray(recordOf(raw).data)
          ? (recordOf(raw).data as unknown[])
          : [];
  const out: DatabasusBackup[] = [];
  const seen = new Set<string>();
  for (const entry of list) {
    const row = recordOf(entry);
    const id = strOf(row, "id");
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      databaseId: strOf(row, "databaseId", "database_id"),
      status: strOf(row, "status"),
      sizeMb: numOf(row.sizeMb),
      durationMs: numOf(row.durationMs),
      verificationStatus: strOf(row, "verificationStatus"),
      createdAt: strOf(row, "createdAt", "created_at"),
      failMessage: strOf(row, "failMessage", "fail_message"),
    });
  }
  out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return out.slice(0, limit);
}

function target(conn: ConnectionRow, path: string): string {
  const url = new URL(conn.baseUrl);
  const basePath = url.pathname.replace(/\/$/, "");
  const qIndex = path.indexOf("?");
  const pathname = qIndex >= 0 ? path.slice(0, qIndex) : path;
  const query = qIndex >= 0 ? path.slice(qIndex + 1) : "";
  url.pathname = `${basePath}${pathname}`;
  url.search = query ? `?${query}` : "";
  return url.toString();
}

function cookiePairs(headers: {
  get(name: string): string | null;
  getSetCookie?: () => string[];
}): string {
  const setters =
    typeof headers.getSetCookie === "function"
      ? headers.getSetCookie()
      : [headers.get("set-cookie") ?? ""].filter(Boolean);
  return setters
    .map((line) => line.split(";")[0]?.trim() ?? "")
    .filter(Boolean)
    .join("; ");
}

const sessionCache = new Map<string, { cookie: string; at: number }>();
const SESSION_TTL_MS = 30 * 60_000;

function extraOf(conn: ConnectionRow): Record<string, unknown> {
  try {
    return recordOf(JSON.parse(conn.extraJson || "{}") as unknown);
  } catch {
    return {};
  }
}

async function apiGet(conn: ConnectionRow, path: string, cookieHeader: string): Promise<unknown> {
  const extra = extraOf(conn);
  const headers: Record<string, string> = {};
  if (cookieHeader) headers.cookie = cookieHeader;
  const res = await httpRequest(target(conn, path), {
    headers,
    timeoutMs: 10000,
    maxBytes: 4 * 1024 * 1024,
    insecureTls: extra.allowInsecureTls === true,
  });
  if (res.status === 401) {
    sessionCache.delete(connectionCacheKey(conn));
    throw new Error(`Databasus HTTP 401 ${path}`);
  }
  if (res.status >= 400) {
    throw new Error(`Databasus HTTP ${res.status} ${path}`);
  }
  return JSON.parse(res.text || "null") as unknown;
}

/** The session cookie for one connection: sign-in for email:password, else the paste. */
async function sessionCookie(conn: ConnectionRow, secret: string): Promise<string> {
  if (!secret.includes(":")) {
    return `databasus_session=${secret};`;
  }
  const cached = sessionCache.get(connectionCacheKey(conn));
  if (cached && Date.now() - cached.at < SESSION_TTL_MS) return cached.cookie;
  const separator = secret.indexOf(":");
  const extra = extraOf(conn);
  const res = await httpRequest(target(conn, "/api/v1/sessions"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: secret.slice(0, separator),
      password: secret.slice(separator + 1),
    }),
    timeoutMs: 10000,
    insecureTls: extra.allowInsecureTls === true,
  });
  const cookie = cookiePairs(res.headers as never);
  if (res.status >= 400 || !cookie) {
    throw new Error(`Databasus sign-in HTTP ${res.status}`);
  }
  sessionCache.set(connectionCacheKey(conn), { cookie, at: Date.now() });
  return cookie;
}

/**
 * Databases with their recent logical backups: sign in, list workspaces, then each
 * workspace's databases and each database's backups (both endpoints require those ids).
 */
export async function fetchDatabasus(conn: ConnectionRow): Promise<{
  databases: DatabasusDatabase[];
  backups: DatabasusBackup[];
}> {
  const secret = conn.secretBlob ? decryptSecret(conn.secretBlob) : "";
  if (!secret) throw new Error("Databasus connection has no secret");
  let cookie = await sessionCookie(conn, secret);

  const get = async (path: string): Promise<unknown> => {
    try {
      return await apiGet(conn, path, cookie);
    } catch (err) {
      // A stale cached sign-in session: wipe it and sign in once more.
      if (secret.includes(":") && err instanceof Error && err.message.includes("401")) {
        sessionCache.delete(connectionCacheKey(conn));
        cookie = await sessionCookie(conn, secret);
        return apiGet(conn, path, cookie);
      }
      throw err;
    }
  };

  const workspaces = normalizeWorkspaces(await get("/api/v1/workspaces?limit=100"));
  const databases: DatabasusDatabase[] = [];
  for (const ws of workspaces.slice(0, 5)) {
    const raw = await get(`/api/v1/databases?workspaceId=${encodeURIComponent(ws.id)}&limit=100`);
    databases.push(...normalizeDatabases(raw));
  }

  const backups: DatabasusBackup[] = [];
  for (const db of databases.slice(0, 20)) {
    try {
      const raw = await get(
        `/api/v1/logical-backups?databaseId=${encodeURIComponent(db.id)}&limit=25`,
      );
      backups.push(...normalizeLogicalBackups(raw, 25));
    } catch {
      // One database's list failing must not blank the rest.
    }
  }
  backups.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  // The same database/backup can surface twice (repeated across workspaces): keep the first.
  const seenDbIds = new Set<string>();
  const uniqueDatabases: DatabasusDatabase[] = [];
  for (const db of databases) {
    if (seenDbIds.has(db.id)) continue;
    seenDbIds.add(db.id);
    uniqueDatabases.push(db);
  }
  const seenBackupIds = new Set<string>();
  const uniqueBackups: DatabasusBackup[] = [];
  for (const b of backups) {
    if (seenBackupIds.has(b.id)) continue;
    seenBackupIds.add(b.id);
    uniqueBackups.push(b);
  }
  return { databases: uniqueDatabases, backups: uniqueBackups.slice(0, 50) };
}
