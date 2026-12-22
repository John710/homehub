/**
 * HomeHub — pure helpers for the "Uptime" widget (no server imports).
 */

export interface UptimeItem {
  url: string;
  label?: string;
  intervalMinutes?: number;
  retries?: number;
  paused?: boolean;
}

/** HTTP methods available for uptime checks. */
export const UPTIME_METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const;
export type UptimeMethod = (typeof UPTIME_METHODS)[number];

export function isUptimeMethod(value: unknown): value is UptimeMethod {
  return typeof value === "string" && (UPTIME_METHODS as readonly string[]).includes(value);
}

export type UptimeState = "up" | "warn" | "down";

export const UPTIME_DEFAULT_INTERVAL = 1;
export const UPTIME_MAX_INTERVAL = 60;
export const UPTIME_MAX_RETRIES = 3;

export interface UptimeIncident {
  id: string;
  startedAt: number;
  recoveredAt: number | null;
  status: number | null;
}

function readBoundedInt(value: unknown, min: number, max: number): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max
    ? value
    : undefined;
}

export const UPTIME_HISTORY_SLOTS = 60;
export const UPTIME_WINDOWS = { day: 1, week: 7, month: 30 } as const;

export interface UptimeWindow {
  total: number;
  up: number;
}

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

export interface UptimeHistoryItem extends UptimeItem {
  /** Availability, % (over all stored history). */
  percent: number;
  total: number;
  up: number;
  /** Availability by check count within each rolling period. */
  windows: Record<keyof typeof UPTIME_WINDOWS, UptimeWindow>;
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
  const seen = new Set<string>();
  const items = raw
    .map((entry) => {
      const item = (entry ?? {}) as Record<string, unknown>;
      const intervalMinutes = readBoundedInt(item.intervalMinutes, 1, UPTIME_MAX_INTERVAL);
      const retries = readBoundedInt(item.retries, 0, UPTIME_MAX_RETRIES);
      return {
        url: typeof item.url === "string" ? item.url.trim() : "",
        label: typeof item.label === "string" && item.label.trim() ? item.label.trim() : undefined,
        ...(intervalMinutes === undefined ? {} : { intervalMinutes }),
        ...(retries === undefined ? {} : { retries }),
        ...(item.paused === true ? { paused: true } : {}),
      };
    })
    .filter((item) => {
      if (!item.url || seen.has(item.url)) return false;
      seen.add(item.url);
      return true;
    });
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
