/**
 * HomeHub — the CrowdSec LAPI client for the widget.
 *
 * Reads the bouncer stream snapshot (GET /v1/decisions/stream?startup=true) with the
 * connection's API key in the header the preset declares (X-Api-Key by default): the full
 * current decision set, counted and listed by the widget.
 *
 * Unbanning is a different credential: upstream registers DELETE /v1/decisions/:id under
 * the machine-JWT auth (POST /v1/watchers/login with {machine_id, password}), NOT under
 * the bouncer key. So the connection secret may carry both, as
 * "<bouncerKey>|<machineId>:<machinePassword>" — the key alone keeps the widget read-only.
 */

import type { integrationConnection } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { httpRequest } from "@/lib/http";

type ConnectionRow = typeof integrationConnection.$inferSelect;

export interface CrowdsecDecision {
  /** LAPI decision id (0 when the payload carried none) — the unban target. */
  id: number;
  value: string;
  scope: string;
  type: string;
  origin: string;
  scenario: string;
  /** Remaining duration as the API spells it ("22h20m11.123s") — shown in the hover details. */
  duration: string;
  /** The same duration in milliseconds (null when unparsable) — the widget counts it down. */
  durationMs: number | null;
  /**
   * Epoch ms when the decision expires, stamped by the fetch (`now + durationMs`) so the
   * widget can tick the remaining time live between polls; null in the pure normalizer.
   */
  expiresAt: number | null;
  /** Geo enrichment from the matching alert's source (empty without machine credentials). */
  country: string;
  asn: string;
  asName: string;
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

const DURATION_UNITS_MS: Record<string, number> = {
  h: 3_600_000,
  m: 60_000,
  s: 1_000,
  ms: 1,
  us: 0.001,
  µs: 0.001,
  ns: 0.000001,
};

/** Pure: a Go duration string ("22h20m11.123s") → milliseconds (null when unparsable). */
export function parseGoDurationMs(raw: string): number | null {
  const text = raw.trim();
  if (!text) return null;
  let total = 0;
  let matched = false;
  for (const match of text.matchAll(/(-?\d+(?:\.\d+)?)(ms|us|µs|ns|h|m|s)/g)) {
    total += Number.parseFloat(match[1]) * DURATION_UNITS_MS[match[2]];
    matched = true;
  }
  return matched ? Math.round(total) : null;
}

/** Pure: one decisions-stream answer ({new: [...]}) or a bare decision array. */
export function normalizeCrowdsecDecisions(raw: unknown): CrowdsecDecision[] {
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(recordOf(raw).new)
      ? (recordOf(raw).new as unknown[])
      : [];
  const out: CrowdsecDecision[] = [];
  for (const entry of list) {
    const row = recordOf(entry);
    const rawId = row.id;
    const duration = strOf(row, "duration");
    out.push({
      id: typeof rawId === "number" ? rawId : Number.parseInt(strOf(row, "id"), 10) || 0,
      value: strOf(row, "value"),
      scope: strOf(row, "scope"),
      type: strOf(row, "type"),
      origin: strOf(row, "origin"),
      scenario: strOf(row, "scenario"),
      duration,
      durationMs: parseGoDurationMs(duration),
      expiresAt: null,
      country: "",
      asn: "",
      asName: "",
    });
  }
  return out;
}

export interface CrowdsecAlertSourceInfo {
  country: string;
  asn: string;
  asName: string;
}

/**
 * Pure: GET /v1/alerts answer → source value → geo info. Alert sources carry the country
 * (cn), AS number and AS name that plain decisions do not — the widget's hover details.
 */
export function normalizeAlertSources(raw: unknown): Map<string, CrowdsecAlertSourceInfo> {
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(recordOf(raw).alerts)
      ? (recordOf(raw).alerts as unknown[])
      : Array.isArray(recordOf(raw).items)
        ? (recordOf(raw).items as unknown[])
        : [];
  const out = new Map<string, CrowdsecAlertSourceInfo>();
  for (const entry of list) {
    const source = recordOf(recordOf(entry).source);
    const info: CrowdsecAlertSourceInfo = {
      country: strOf(source, "cn", "country"),
      asn: (() => {
        const v = source.as_number ?? source.asn;
        return typeof v === "number" ? String(v) : strOf(source, "as_number", "asn");
      })(),
      asName: strOf(source, "as_name", "asName"),
    };
    if (!info.country && !info.asn && !info.asName) continue;
    for (const key of [strOf(source, "value"), strOf(source, "ip")]) {
      if (key && !out.has(key)) out.set(key, info);
    }
  }
  return out;
}

function extraOf(conn: ConnectionRow): Record<string, unknown> {
  try {
    const parsed = JSON.parse(conn.extraJson || "{}") as unknown;
    return recordOf(parsed);
  } catch {
    return {};
  }
}

export interface CrowdsecSecret {
  apiKey: string;
  machineId: string;
  machinePassword: string;
}

/** Pure: "<bouncerKey>" (read-only) or "<bouncerKey>|<machineId>:<machinePassword>". */
export function parseCrowdsecSecret(secret: string): CrowdsecSecret {
  const [apiKeyPart = "", credsPart = ""] = secret.split("|");
  const separator = credsPart.indexOf(":");
  return {
    apiKey: apiKeyPart.trim(),
    machineId: separator > 0 ? credsPart.slice(0, separator).trim() : "",
    machinePassword: separator > 0 ? credsPart.slice(separator + 1) : "",
  };
}

/**
 * Pure: assembles the stored secret from the bouncer key plus the optional machine
 * credentials (the connection form's separate login/password fields).
 */
export function buildCrowdsecSecret(
  apiKey: string,
  machineId: string,
  machinePassword: string,
): string {
  const key = parseCrowdsecSecret(apiKey).apiKey;
  const login = machineId.trim();
  return login && machinePassword ? `${key}|${login}:${machinePassword}` : key;
}

function secretOf(conn: ConnectionRow): CrowdsecSecret {
  return parseCrowdsecSecret(conn.secretBlob ? decryptSecret(conn.secretBlob) : "");
}

/** Whether the connection carries machine credentials — i.e. the widget may offer unban. */
export function crowdsecCanUnban(conn: ConnectionRow): boolean {
  const { machineId, machinePassword } = secretOf(conn);
  return Boolean(machineId && machinePassword);
}

/** The current decision set behind the connection's API key. */
export async function fetchCrowdsecDecisions(conn: ConnectionRow): Promise<CrowdsecDecision[]> {
  const extra = extraOf(conn);
  const headerName =
    typeof extra.headerName === "string" && extra.headerName ? extra.headerName : "X-Api-Key";
  const { apiKey: secret } = secretOf(conn);
  const target = new URL("/v1/decisions/stream?startup=true", conn.baseUrl).toString();
  const res = await httpRequest(target, {
    headers: { [headerName]: secret },
    timeoutMs: 10000,
    maxBytes: 8 * 1024 * 1024,
    insecureTls: extra.allowInsecureTls === true,
  });
  if (res.status >= 400) {
    throw new Error(`CrowdSec HTTP ${res.status} /v1/decisions/stream`);
  }
  const decisions = normalizeCrowdsecDecisions(JSON.parse(res.text || "{}") as unknown);
  // Stamp the expiry against the fetch moment — the widget counts down from it live.
  const now = Date.now();
  for (const d of decisions) {
    d.expiresAt = d.durationMs !== null ? now + d.durationMs : null;
  }
  await applyAlertSources(conn, decisions);
  return decisions;
}

/** Decisions covering one IP/range (the widget's IP check): GET /v1/decisions?ip=… */
export async function fetchCrowdsecDecisionForValue(
  conn: ConnectionRow,
  value: string,
): Promise<CrowdsecDecision[]> {
  const extra = extraOf(conn);
  const headerName =
    typeof extra.headerName === "string" && extra.headerName ? extra.headerName : "X-Api-Key";
  const { apiKey: secret } = secretOf(conn);
  const target = new URL("/v1/decisions", conn.baseUrl);
  target.searchParams.set("ip", value);
  const res = await httpRequest(target.toString(), {
    headers: { [headerName]: secret },
    timeoutMs: 10000,
    maxBytes: 8 * 1024 * 1024,
    insecureTls: extra.allowInsecureTls === true,
  });
  if (res.status >= 400) {
    throw new Error(`CrowdSec HTTP ${res.status} /v1/decisions`);
  }
  const decisions = normalizeCrowdsecDecisions(JSON.parse(res.text || "[]") as unknown);
  const now = Date.now();
  for (const d of decisions) {
    d.expiresAt = d.durationMs !== null ? now + d.durationMs : null;
  }
  await applyAlertSources(conn, decisions);
  return decisions;
}

// ── Unban: machine JWT login (POST /v1/watchers/login) + DELETE /v1/decisions/:id ─────────────

const tokenCache = new Map<string, { token: string; at: number }>();
const TOKEN_TTL_MS = 30 * 60_000;
const alertsCache = new Map<
  string,
  { at: number; sources: Map<string, CrowdsecAlertSourceInfo> }
>();
const ALERTS_TTL_MS = 5 * 60_000;

/**
 * Country/ASN per decision value from the recent alerts (machine JWT; cached a few
 * minutes). Best-effort enrichment: without machine credentials or on any failure the
 * decisions simply keep empty geo fields.
 */
async function applyAlertSources(
  conn: ConnectionRow,
  decisions: CrowdsecDecision[],
): Promise<void> {
  const creds = secretOf(conn);
  if (!creds.machineId || !creds.machinePassword || decisions.length === 0) return;
  let sources = alertsCache.get(conn.id)?.sources;
  if (alertsCache.get(conn.id) && Date.now() - alertsCache.get(conn.id)!.at >= ALERTS_TTL_MS) {
    sources = undefined;
  }
  if (!sources) {
    try {
      const extra = extraOf(conn);
      const attempt = async (token: string) =>
        httpRequest(new URL("/v1/alerts?limit=100", conn.baseUrl).toString(), {
          headers: { authorization: `Bearer ${token}`, "user-agent": "crowdsec-homehub/1.0" },
          timeoutMs: 10000,
          maxBytes: 8 * 1024 * 1024,
          insecureTls: extra.allowInsecureTls === true,
        });
      let res = await attempt(await machineToken(conn, creds));
      if (res.status === 401) {
        tokenCache.delete(conn.id);
        res = await attempt(await machineToken(conn, creds));
      }
      if (res.status >= 400) return;
      sources = normalizeAlertSources(JSON.parse(res.text || "[]") as unknown);
      alertsCache.set(conn.id, { at: Date.now(), sources });
    } catch {
      return;
    }
  }
  for (const d of decisions) {
    const info = sources.get(d.value);
    if (info) {
      d.country = info.country;
      d.asn = info.asn;
      d.asName = info.asName;
    }
  }
}

async function machineToken(conn: ConnectionRow, creds: CrowdsecSecret): Promise<string> {
  const cached = tokenCache.get(conn.id);
  if (cached && Date.now() - cached.at < TOKEN_TTL_MS) return cached.token;
  const extra = extraOf(conn);
  const res = await httpRequest(new URL("/v1/watchers/login", conn.baseUrl).toString(), {
    method: "POST",
    // LAPI's authenticator rejects a User-Agent without a "/" (Node's default is just
    // "node") with the same "incorrect Username or Password" as a bad password.
    headers: { "content-type": "application/json", "user-agent": "crowdsec-homehub/1.0" },
    body: JSON.stringify({ machine_id: creds.machineId, password: creds.machinePassword }),
    timeoutMs: 10000,
    maxBytes: 1024 * 1024,
    insecureTls: extra.allowInsecureTls === true,
  });
  const token = strOf(recordOf(JSON.parse(res.text || "{}") as unknown), "token");
  if (res.status >= 400 || !token) {
    throw new Error(`CrowdSec machine login HTTP ${res.status}`);
  }
  tokenCache.set(conn.id, { token, at: Date.now() });
  return token;
}

/** Expires one decision (the widget's unban button): DELETE /v1/decisions/:id under the machine JWT. */
export async function deleteCrowdsecDecision(
  conn: ConnectionRow,
  decisionId: number,
): Promise<void> {
  const creds = secretOf(conn);
  if (!creds.machineId || !creds.machinePassword) {
    throw new Error("CrowdSec unban needs machine credentials in the connection secret");
  }
  const extra = extraOf(conn);
  const attempt = async (token: string) =>
    httpRequest(new URL(`/v1/decisions/${decisionId}`, conn.baseUrl).toString(), {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}`, "user-agent": "crowdsec-homehub/1.0" },
      timeoutMs: 10000,
      maxBytes: 1024 * 1024,
      insecureTls: extra.allowInsecureTls === true,
    });
  let res = await attempt(await machineToken(conn, creds));
  if (res.status === 401) {
    // A stale cached token: drop it, log in again and retry once.
    tokenCache.delete(conn.id);
    res = await attempt(await machineToken(conn, creds));
  }
  if (res.status >= 400) {
    throw new Error(`CrowdSec DELETE /v1/decisions HTTP ${res.status}`);
  }
}
