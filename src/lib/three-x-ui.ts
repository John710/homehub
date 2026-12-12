/**
 * HomeHub — the 3x-ui panel client for the widget.
 *
 * The connection secret is either "username:password" (the client logs in through
 * POST /login — minting a CSRF token first on panels that require one — and replays the
 * session cookie) or a bare Bearer API token minted in the panel, which every call then
 * carries directly. Responses are the panel envelope ({success, msg, obj}); the obj
 * shapes differ between panel versions (full inbounds vs the lightweight projection,
 * nested status sections), so normalization reads what is there and ignores the rest.
 */

import { createHash } from "node:crypto";
import type { integrationConnection } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { httpRequest } from "@/lib/http";

type ConnectionRow = typeof integrationConnection.$inferSelect;

export interface XuiInbound {
  id: number | null;
  remark: string;
  tag: string;
  protocol: string;
  port: number | null;
  /** null when the panel's projection does not carry it. */
  enable: boolean | null;
  /** Traffic counters in bytes; null when not reported. */
  up: number | null;
  down: number | null;
  total: number | null;
}

export interface XuiServerStatus {
  cpuPercent: number | null;
  memUsed: number | null;
  memTotal: number | null;
  diskUsed: number | null;
  diskTotal: number | null;
  xrayState: string | null;
  xrayVersion: string | null;
  uptime: number | null;
  /** Current throughput in bytes/s (netIO). */
  netUp: number | null;
  netDown: number | null;
  /** Cumulative traffic in bytes since the panel's counter started (netTraffic). */
  totalSent: number | null;
  totalReceived: number | null;
  tcpCount: number | null;
  udpCount: number | null;
}

function recordOf(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function numOf(row: Record<string, unknown>, ...keys: string[]): number | null {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
  }
  return null;
}

function strOf(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value) return value;
  }
  return "";
}

/** Pure: the inbounds of either panel generation (full objects or the light projection). */
export function normalizeXuiInbounds(obj: unknown): XuiInbound[] {
  if (!Array.isArray(obj)) return [];
  const out: XuiInbound[] = [];
  for (const entry of obj) {
    const row = recordOf(entry);
    if (Object.keys(row).length === 0) continue;
    const traffic = recordOf(row.traffic);
    out.push({
      id: numOf(row, "id"),
      remark: strOf(row, "remark", "name") || strOf(row, "tag"),
      tag: strOf(row, "tag"),
      protocol: strOf(row, "protocol"),
      port: numOf(row, "port"),
      enable: typeof row.enable === "boolean" ? row.enable : null,
      up: numOf(row, "up") ?? numOf(traffic, "up", "upBytes"),
      down: numOf(row, "down") ?? numOf(traffic, "down", "downBytes"),
      total: numOf(row, "totalGB", "total") ?? numOf(traffic, "totalGB", "total"),
    });
  }
  return out;
}

/** Pure: the server snapshot, whatever nesting the panel generation uses. */
export function normalizeXuiStatus(obj: unknown): XuiServerStatus {
  const row = recordOf(obj);
  const cpu = recordOf(row.cpu);
  const memory = recordOf(row.memory ?? row.mem);
  const disk = recordOf(row.disk);
  const network = recordOf(row.network ?? row.netIO);
  const netTraffic = recordOf(row.netTraffic);
  const xray = recordOf(row.xray);
  const cpuRaw = typeof row.cpu === "number" ? row.cpu : numOf(cpu, "percent", "usage", "value");
  return {
    cpuPercent: cpuRaw !== null && cpuRaw <= 1 ? cpuRaw * 100 : cpuRaw,
    memUsed: numOf(memory, "current", "used"),
    memTotal: numOf(memory, "total"),
    diskUsed: numOf(disk, "current", "used"),
    diskTotal: numOf(disk, "total"),
    xrayState: strOf(xray, "state") || (typeof row.xray === "string" ? row.xray : "") || null,
    xrayVersion: strOf(xray, "version") || null,
    uptime: numOf(row, "uptime"),
    netUp: numOf(network, "up", "upBytes", "tx", "send"),
    netDown: numOf(network, "down", "downBytes", "rx", "receive"),
    totalSent: numOf(netTraffic, "sent", "up"),
    totalReceived: numOf(netTraffic, "recv", "received", "down"),
    tcpCount: numOf(row, "tcpCount"),
    udpCount: numOf(row, "udpCount"),
  };
}

// ── Session handling ──────────────────────────────────────────────────────────────────────────

/** "name=value" pairs out of Set-Cookie headers, ready to replay as one Cookie header. */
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
const SESSION_TTL_MS = 10 * 60_000;

function target(conn: ConnectionRow, path: string): string {
  // Panels often live under a random web base path ("https://host/<random>/") — an absolute
  // path would discard it, so the base path is joined instead.
  const url = new URL(conn.baseUrl);
  const basePath = url.pathname.replace(/\/$/, "");
  url.pathname = `${basePath}${path}`;
  url.search = "";
  return url.toString();
}

function secretOf(conn: ConnectionRow): string {
  return conn.secretBlob ? decryptSecret(conn.secretBlob) : "";
}

/** The connection's self-signed-certificate opt-in (parsed locally — no DB imports here). */
function allowInsecure(conn: ConnectionRow): boolean {
  try {
    const extra = JSON.parse(conn.extraJson || "{}") as Record<string, unknown>;
    return extra.allowInsecureTls === true;
  } catch {
    return false;
  }
}

/** Logs in (CSRF token first, where the panel mints one) and caches the session cookie. */
async function login(conn: ConnectionRow, username: string, password: string): Promise<string> {
  const headers: Record<string, string> = {};
  let cookie = "";

  try {
    const csrf = await httpRequest(target(conn, "/csrf-token"), {
      timeoutMs: 8000,
      insecureTls: allowInsecure(conn),
    });
    if (csrf.status < 400) {
      const parsed = JSON.parse(csrf.text || "{}") as Record<string, unknown>;
      const token = parsed.csrfToken ?? parsed.obj;
      if (typeof token === "string" && token) headers["x-csrf-token"] = token;
      cookie = cookiePairs(csrf.headers);
    }
  } catch {
    // Older panels have no CSRF endpoint — the login below works without it.
  }
  if (cookie) headers.cookie = cookie;

  const res = await httpRequest(target(conn, "/login"), {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
    timeoutMs: 8000,
    insecureTls: allowInsecure(conn),
  });
  const loginCookie = cookiePairs(res.headers);
  if (res.status >= 400 || !loginCookie) {
    throw new Error("3x-ui login failed");
  }
  sessionCache.set(cacheKey(conn), { cookie: loginCookie, at: Date.now() });
  return loginCookie;
}

function cacheKey(conn: ConnectionRow): string {
  return `${conn.id}|${conn.baseUrl}|${createHash("sha256")
    .update(conn.secretBlob ?? "")
    .digest("hex")}`;
}

async function sessionCookie(
  conn: ConnectionRow,
  username: string,
  password: string,
): Promise<string> {
  const cached = sessionCache.get(cacheKey(conn));
  if (cached && Date.now() - cached.at < SESSION_TTL_MS) return cached.cookie;
  return login(conn, username, password);
}

interface PanelAnswer {
  obj: unknown;
}

/** One authenticated panel GET, with a single re-login retry on rejection. */
async function panelGet(conn: ConnectionRow, path: string): Promise<PanelAnswer> {
  const secret = secretOf(conn);
  if (!secret) throw new Error("3x-ui connection has no secret");

  const bearer = !secret.includes(":");
  const separator = secret.indexOf(":");
  const username = bearer ? "" : secret.slice(0, separator);
  const password = bearer ? "" : secret.slice(separator + 1);

  const call = async (
    cookie: string,
  ): Promise<{ status: number; parsed: Record<string, unknown> }> => {
    const headers: Record<string, string> = {};
    if (bearer) headers.authorization = `Bearer ${secret}`;
    else if (cookie) headers.cookie = cookie;
    const res = await httpRequest(target(conn, path), {
      headers,
      timeoutMs: 10000,
      maxBytes: 1024 * 1024,
      insecureTls: allowInsecure(conn),
    });
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(res.text || "{}") as Record<string, unknown>;
    } catch {
      return { status: 401, parsed: { success: false } };
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return { status: 401, parsed: { success: false } };
    return { status: res.status, parsed };
  };

  let cookie = bearer ? "" : await sessionCookie(conn, username, password);
  let { status, parsed } = await call(cookie);
  const rejected = status === 401 || status === 403 || parsed.success === false;
  if (rejected && !bearer) {
    sessionCache.delete(cacheKey(conn));
    cookie = await login(conn, username, password);
    ({ status, parsed } = await call(cookie));
  }
  if (status >= 400) throw new Error(`3x-ui HTTP ${status}`);
  if (parsed.success === false) {
    throw new Error(typeof parsed.msg === "string" && parsed.msg ? parsed.msg : "3x-ui error");
  }
  return { obj: parsed.obj ?? parsed };
}

/** The panel's machine snapshot. */
export async function fetchXuiStatus(conn: ConnectionRow): Promise<XuiServerStatus> {
  const { obj } = await panelGet(conn, "/panel/api/server/status");
  const status = normalizeXuiStatus(obj);
  if (!Object.values(status).some((value) => value !== null))
    throw new Error("Invalid 3x-ui status response");
  return status;
}

/** The panel's inbounds (enabled first is the widget's call, not the client's). */
export async function fetchXuiInbounds(conn: ConnectionRow): Promise<XuiInbound[]> {
  const { obj } = await panelGet(conn, "/panel/api/inbounds/list");
  if (!Array.isArray(obj)) throw new Error("Invalid 3x-ui inbounds response");
  return normalizeXuiInbounds(obj);
}
