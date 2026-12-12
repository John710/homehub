/**
 * HomeHub — the AdGuard Home client for the widget.
 *
 * AdGuard Home's control API (/control/*) on the connection's base URL (the Pi's
 * address, usually http://<pi>:3000), authenticated with HTTP Basic — the web UI login
 * (extras.username + the encrypted password secret). Reads protection status, aggregate
 * stats and the recent blocked query log; can toggle filtering protection on/off.
 */

import type { integrationConnection } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { httpRequest } from "@/lib/http";

type ConnectionRow = typeof integrationConnection.$inferSelect;

export interface AdguardStatus {
  version: string;
  protectionEnabled: boolean;
}

export interface AdguardStats {
  queries: number;
  blocked: number;
  /** Share of queries blocked, 0..100 (0 when there were no queries). */
  blockedPercent: number;
  /** Mean processing time in milliseconds (the API reports seconds). */
  avgMs: number | null;
}

export type AdguardQueryCategory = "blocked" | "allowed" | "rewritten" | "plain";

export interface AdguardQuery {
  domain: string;
  client: string;
  /** Epoch ms of the query, 0 when unknown. */
  at: number;
  /** Raw querylog reason ("FilteredBlackList", "NotFiltered", …). */
  reason: string;
  category: AdguardQueryCategory;
  /** Joined answer values ("1.2.3.4, 5.6.7.8"), "" when unknown. */
  answer: string;
  upstream: string;
}

export interface AdguardState {
  status: AdguardStatus;
  stats: AdguardStats;
  queries: AdguardQuery[];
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

/** Pure: GET /control/status answer. */
export function normalizeAdguardStatus(raw: unknown): AdguardStatus {
  const row = recordOf(raw);
  return {
    version: strOf(row, "version"),
    protectionEnabled: row.protection_enabled === true,
  };
}

/** Pure: GET /control/stats answer (avg_processing_time is in seconds upstream). */
export function normalizeAdguardStats(raw: unknown): AdguardStats {
  const row = recordOf(raw);
  const queries = numOf(row.num_dns_queries) ?? 0;
  const blocked = numOf(row.num_blocked_filtering) ?? 0;
  const avgSeconds = numOf(row.avg_processing_time);
  return {
    queries,
    blocked,
    blockedPercent: queries > 0 ? (blocked / queries) * 100 : 0,
    avgMs: avgSeconds === null ? null : Math.round(avgSeconds * 1000),
  };
}

/**
 * Pure: GET /control/querylog answer ({data: [...]}) → every entry, newest first,
 * categorized by reason: Filtered* is blocked, *White* is allowed, Rewritten* is
 * rewritten, and plain pass-through (NotFiltered) stays uncategorized.
 */
export function normalizeAdguardQueryLog(raw: unknown): AdguardQuery[] {
  const root = recordOf(raw);
  const list = Array.isArray(raw) ? raw : Array.isArray(root.data) ? (root.data as unknown[]) : [];
  const out: AdguardQuery[] = [];
  for (const entry of list) {
    const row = recordOf(entry);
    const question = recordOf(row.question);
    const domain = strOf(question, "name") || strOf(row, "domain");
    if (!domain) continue;
    const reason = strOf(row, "reason");
    // Whitelisted traffic is explicitly allowed (green); plain pass-through entries
    // (NotFiltered) stay uncategorized/colorless in the widget.
    const category: AdguardQueryCategory = reason.startsWith("Rewritten")
      ? "rewritten"
      : reason.includes("White")
        ? "allowed"
        : reason.startsWith("Filtered")
          ? "blocked"
          : "plain";
    const at = Date.parse(strOf(row, "time"));
    const answer = Array.isArray(row.answer)
      ? row.answer
          .map((a) => strOf(recordOf(a), "value"))
          .filter(Boolean)
          .join(", ")
      : "";
    out.push({
      domain,
      client: strOf(row, "client"),
      at: Number.isNaN(at) ? 0 : at,
      reason,
      category,
      answer,
      upstream: strOf(row, "upstream"),
    });
  }
  out.sort((a, b) => b.at - a.at);
  return out;
}

function extraOf(conn: ConnectionRow): Record<string, unknown> {
  try {
    return recordOf(JSON.parse(conn.extraJson || "{}") as unknown);
  } catch {
    return {};
  }
}

function targetUrl(conn: ConnectionRow, path: string, query?: Record<string, string>): string {
  const url = new URL(conn.baseUrl);
  const basePath = url.pathname.replace(/\/$/, "");
  url.pathname = `${basePath}${path}`;
  url.search = "";
  for (const [key, value] of Object.entries(query ?? {})) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

function headersOf(conn: ConnectionRow): Record<string, string> {
  const extra = extraOf(conn);
  const username = typeof extra.username === "string" ? extra.username : "";
  const password = conn.secretBlob ? decryptSecret(conn.secretBlob) : "";
  if (!username && !password) return {};
  const credentials = Buffer.from(`${username}:${password}`).toString("base64");
  return { authorization: `Basic ${credentials}` };
}

async function getJson(
  conn: ConnectionRow,
  path: string,
  query?: Record<string, string>,
): Promise<unknown> {
  const res = await httpRequest(targetUrl(conn, path, query), {
    headers: headersOf(conn),
    timeoutMs: 10000,
    maxBytes: 4 * 1024 * 1024,
    insecureTls: extraOf(conn).allowInsecureTls === true,
  });
  if (res.status >= 400) {
    throw new Error(`AdGuard HTTP ${res.status} ${path}`);
  }
  return JSON.parse(res.text || "null") as unknown;
}

/** Protection status, aggregate stats and the recent blocked queries in one round. */
export async function fetchAdguardState(conn: ConnectionRow): Promise<AdguardState> {
  const [statusRaw, statsRaw, logRaw] = await Promise.all([
    getJson(conn, "/control/status"),
    getJson(conn, "/control/stats"),
    getJson(conn, "/control/querylog", { limit: "50", offset: "0" }).catch(() => ({ data: [] })),
  ]);
  return {
    status: normalizeAdguardStatus(statusRaw),
    stats: normalizeAdguardStats(statsRaw),
    queries: normalizeAdguardQueryLog(logRaw).slice(0, 50),
  };
}

/** Toggles filtering protection (POST /control/protect). */
export async function setAdguardProtection(conn: ConnectionRow, enabled: boolean): Promise<void> {
  const res = await httpRequest(targetUrl(conn, "/control/protect"), {
    method: "POST",
    headers: { ...headersOf(conn), "content-type": "application/json" },
    body: JSON.stringify({ host: "", enabled }),
    timeoutMs: 10000,
    maxBytes: 1024 * 1024,
    insecureTls: extraOf(conn).allowInsecureTls === true,
  });
  if (res.status >= 400) {
    throw new Error(`AdGuard HTTP ${res.status} /control/protect`);
  }
}
