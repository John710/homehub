/**
 * HomeHub — the Zerobyte client for the widget, over Zerobyte's own API v1.
 *
 * Auth (per the upstream source, app/server/modules/auth + lib/auth):
 * an organisation API key — created under Zerobyte Settings → API keys, `zb_`-prefixed —
 * is sent as the `x-api-key` header and is honoured on /api/v1/* routes only; the org is
 * taken from the key. As the legacy fallback a pasted browser session cookie is sent as-is
 * (`zerobyte.session_token=…`, or a whole "name=value; …" header); a bare pasted value is
 * sent under both the current (`zerobyte.`) and the older (`better-auth.`) cookie names.
 *
 * Reads GET /api/v1/repositories and GET /api/v1/backups — the latter lists backup
 * *schedules*, whose lastBackupStatus/lastBackupAt are the widget's "recent backups rows".
 * Field shapes follow the upstream DTOs (repositories.dto / backups.dto); a generic
 * {id, repositoryId, status, createdAt} backup list is still accepted for older shapes.
 */

import type { integrationConnection } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { httpRequest } from "@/lib/http";

type ConnectionRow = typeof integrationConnection.$inferSelect;

export interface ZerobyteRepository {
  id: string;
  shortId: string;
  name: string;
  /** The backend type ("sftp", "s3", …) — `type` upstream, `backend` in older shapes. */
  backend: string;
  status: string;
  lastError: string;
}

export interface ZerobyteBackup {
  id: string;
  repositoryId: string;
  /** Last run status ("success" | "error" | "in_progress" | "warning") or a legacy value. */
  status: string;
  /** Last run time as an ISO string, or "" when unknown. */
  createdAt: string;
  /** The schedule's name (empty for the legacy snapshot shape). */
  name: string;
  enabled: boolean;
  /** Next scheduled run as an ISO string, or "" when unknown. */
  nextBackupAt: string;
  error: string;
  /** Processed size (bytes) of the repository's latest snapshot, or null when unknown. */
  sizeBytes: number | null;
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

/** A numeric id (schedules use one upstream) as a string, "" when absent. */
function idOf(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value) return value;
    if (typeof value === "number") return String(value);
  }
  return "";
}

/** Epoch milliseconds (or an ISO string) → ISO string; "" when unknown. */
function isoOf(value: unknown): string {
  if (typeof value === "number" && value > 0) return new Date(value).toISOString();
  if (typeof value === "string" && value) return value;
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
  const seen = new Set<string>();
  for (const entry of listOf(raw, "repositories", "data", "items")) {
    const row = recordOf(entry);
    const id = strOf(row, "id", "shortId");
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      shortId: strOf(row, "shortId"),
      name: strOf(row, "name", "title") || id,
      backend: strOf(row, "type", "backend"),
      status: strOf(row, "status"),
      lastError: strOf(row, "lastError"),
    });
  }
  return out;
}

/**
 * Pure: GET /api/v1/backups answer — backup schedules upstream ({lastBackupStatus,
 * lastBackupAt, repositoryId, …}), newest activity first; the generic snapshot shape
 * ({id, repositoryId, status, createdAt}) is accepted as before.
 */
export function normalizeBackups(raw: unknown): ZerobyteBackup[] {
  const out: ZerobyteBackup[] = [];
  const seen = new Set<string>();
  for (const entry of listOf(raw, "backups", "data", "items")) {
    const row = recordOf(entry);
    const isSchedule =
      "lastBackupStatus" in row || "lastBackupAt" in row || "cronExpression" in row;
    if (isSchedule) {
      const id = idOf(row, "shortId", "id");
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        repositoryId:
          strOf(row, "repositoryId") || strOf(recordOf(row.repository), "id", "shortId"),
        status: strOf(row, "lastBackupStatus", "status"),
        createdAt: isoOf(row.lastBackupAt),
        name: strOf(row, "name"),
        enabled: row.enabled === true,
        nextBackupAt: isoOf(row.nextBackupAt),
        error: strOf(row, "lastBackupError"),
        sizeBytes: null,
      });
    } else {
      const id = idOf(row, "id", "shortId", "snapshotId");
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        repositoryId: strOf(row, "repositoryId", "repository_id", "repository"),
        status: strOf(row, "status", "state"),
        createdAt: isoOf(row.createdAt ?? row.created_at ?? row.startedAt ?? row.time),
        name: strOf(row, "name"),
        // The legacy snapshot shape has no enabled flag — don't badge it "disabled".
        enabled: true,
        nextBackupAt: "",
        error: strOf(row, "lastBackupError", "error"),
        sizeBytes: null,
      });
    }
  }
  out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return out.slice(0, 50);
}

function numOf(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Pure: the processed size (bytes) of the newest snapshot in a
 * GET /api/v1/repositories/:shortId/snapshots answer ({time, size, summary} items),
 * or null when the list carries none.
 */
export function latestSnapshotSize(raw: unknown): number | null {
  let bestTime = -Infinity;
  let bestSize: number | null = null;
  for (const entry of listOf(raw, "snapshots", "data", "items")) {
    const row = recordOf(entry);
    const timeRaw = row.time;
    const time =
      typeof timeRaw === "number"
        ? timeRaw
        : typeof timeRaw === "string"
          ? Date.parse(timeRaw)
          : NaN;
    const size =
      numOf(row.size) ??
      numOf(recordOf(row.summary).total_bytes_processed) ??
      numOf(row.total_bytes_processed);
    if (size === null) continue;
    const stamp = Number.isNaN(time) ? 0 : time;
    if (stamp >= bestTime) {
      bestTime = stamp;
      bestSize = size;
    }
  }
  return bestSize;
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

/** The auth headers for a secret: an API key (`zb_…`) as x-api-key, else the cookie fallback. */
export function zerobyteAuthHeaders(secret: string): Record<string, string> {
  const value = secret.trim();
  if (value.startsWith("zb_")) return { "x-api-key": value };
  const cookiePair = value.replace(/^cookie:\s*/i, "");
  if (cookiePair.includes("=")) return { cookie: cookiePair };
  return {
    cookie: `zerobyte.session_token=${cookiePair}; better-auth.session_token=${cookiePair}`,
  };
}

/** Repositories with their backup schedules (the last run of each). */
export async function fetchZerobyte(conn: ConnectionRow): Promise<{
  repositories: ZerobyteRepository[];
  backups: ZerobyteBackup[];
}> {
  const secret = conn.secretBlob ? decryptSecret(conn.secretBlob) : "";
  if (!secret) throw new Error("Zerobyte connection has no secret");
  const headers = zerobyteAuthHeaders(secret);
  const extra = extraOf(conn);
  const get = async (path: string): Promise<unknown> => {
    const res = await httpRequest(target(conn, path), {
      headers,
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
  const repositories = normalizeRepositories(reposRaw);
  const backups = normalizeBackups(backupsRaw);
  // Each schedule card also shows a size: the latest snapshot's processed bytes in its
  // repository (one snapshots read per repository, failures just leave the size empty).
  const sizeByRepo = new Map<string, number>();
  for (const repo of repositories.slice(0, 10)) {
    const key = repo.shortId || repo.id;
    if (!key) continue;
    try {
      const size = latestSnapshotSize(
        await get(`/api/v1/repositories/${encodeURIComponent(key)}/snapshots`),
      );
      if (size !== null) {
        sizeByRepo.set(repo.id, size);
        if (repo.shortId) sizeByRepo.set(repo.shortId, size);
      }
    } catch {
      // No size for this repository's cards.
    }
  }
  for (const backup of backups) {
    backup.sizeBytes = sizeByRepo.get(backup.repositoryId) ?? null;
  }
  return { repositories, backups };
}
