/**
 * HomeHub — the CrowdSec LAPI client for the widget.
 *
 * Reads the bouncer stream snapshot (GET /v1/decisions/stream?startup=true) with the
 * connection's API key in the header the preset declares (X-Api-Key by default): the full
 * current decision set, counted and listed by the widget.
 */

import type { integrationConnection } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { httpRequest } from "@/lib/http";

type ConnectionRow = typeof integrationConnection.$inferSelect;

export interface CrowdsecDecision {
  value: string;
  scope: string;
  type: string;
  origin: string;
  scenario: string;
  /** Remaining duration as the API spells it ("22h20m11s…") — displayed as-is. */
  duration: string;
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
    out.push({
      value: strOf(row, "value"),
      scope: strOf(row, "scope"),
      type: strOf(row, "type"),
      origin: strOf(row, "origin"),
      scenario: strOf(row, "scenario"),
      duration: strOf(row, "duration"),
    });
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

/** The current decision set behind the connection's API key. */
export async function fetchCrowdsecDecisions(conn: ConnectionRow): Promise<CrowdsecDecision[]> {
  const extra = extraOf(conn);
  const headerName =
    typeof extra.headerName === "string" && extra.headerName ? extra.headerName : "X-Api-Key";
  const secret = conn.secretBlob ? decryptSecret(conn.secretBlob) : "";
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
  return normalizeCrowdsecDecisions(JSON.parse(res.text || "{}") as unknown);
}
