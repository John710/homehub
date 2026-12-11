/**
 * HomeHub — pure helpers for the "Uptime" widget (no server imports).
 */

export interface UptimeItem {
  url: string;
  label?: string;
}

/** HTTP methods available for uptime checks. */
export const UPTIME_METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const;
export type UptimeMethod = (typeof UPTIME_METHODS)[number];

export function isUptimeMethod(value: unknown): value is UptimeMethod {
  return typeof value === "string" && (UPTIME_METHODS as readonly string[]).includes(value);
}

export type UptimeState = "up" | "warn" | "down";

export interface UptimeSample {
  ok: boolean;
  state: UptimeState;
  /** Response code; null — the request failed. */
  status: number | null;
  /** How long the check took, ms; null on samples stored before it was recorded. */
  latencyMs: number | null;
  /** Check moment, epoch ms. */
  at: number;
}

export interface UptimeHistoryItem {
  url: string;
  label?: string;
  /** Availability, % (over all stored history). */
  percent: number;
  total: number;
  up: number;
  /** Days until the TLS certificate expires (https addresses), or null when unknown or not https. */
  certDaysLeft: number | null;
  samples: UptimeSample[];
}

/**
 * Reads the list of addresses from the config. Also supports the old single-address
 * format (`{ url, label }`) — it becomes a single list item.
 */
export function parseUptimeItems(config: Record<string, unknown>): UptimeItem[] {
  const raw = Array.isArray(config.items) ? config.items : [];
  const items = raw
    .map((entry) => {
      const item = (entry ?? {}) as { url?: unknown; label?: unknown };
      return {
        url: typeof item.url === "string" ? item.url.trim() : "",
        label: typeof item.label === "string" && item.label.trim() ? item.label.trim() : undefined,
      };
    })
    .filter((item) => item.url.length > 0);
  if (items.length === 0 && typeof config.url === "string" && config.url.trim()) {
    items.push({
      url: config.url.trim(),
      label:
        typeof config.label === "string" && config.label.trim() ? config.label.trim() : undefined,
    });
  }
  return items;
}

/** Availability in percent (one decimal place). Without data — 100%. */
export function uptimePercent(total: number, up: number): number {
  if (total <= 0) return 100;
  return Math.round((up / total) * 1000) / 10;
}

/**
 * Response classification:
 *  - `up` (green): 2xx/3xx or an explicitly expected status;
 *  - `warn` (yellow): 401/403 — the service responds but requires authorization;
 *  - `down` (red): everything else (404, 5xx, network error).
 */
export function classifyStatus(status: number | null, expectStatus?: number): UptimeState {
  if (status === null) return "down";
  if (expectStatus !== undefined && status === expectStatus) return "up";
  if (status >= 200 && status < 400) return "up";
  if (status === 401 || status === 403) return "warn";
  return "down";
}
