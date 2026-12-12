/**
 * HomeHub — the pure reading of a speedtest widget config's measurement history.
 *
 * Kept free of the database (unlike speedtest.ts) so unit tests can import it without
 * opening the live database. The history lives in the widget config itself: `results`
 * (newest last, capped), with the legacy single `lastResult` as a one-entry fallback.
 */

export interface StoredSpeedResult {
  pingMs: number | null;
  downMbps: number | null;
  upMbps: number | null;
  at: number;
}

export const SPEED_HISTORY_MAX = 50;

/** The stored history of a speedtest widget config (results, with the legacy lastResult). */
export function speedResultsOf(config: Record<string, unknown>): StoredSpeedResult[] {
  const raw = config.results;
  if (Array.isArray(raw)) {
    const out: StoredSpeedResult[] = [];
    for (const entry of raw) {
      if (entry === null || typeof entry !== "object") continue;
      const row = entry as Record<string, unknown>;
      const at = typeof row.at === "number" ? row.at : 0;
      if (!at) continue;
      out.push({
        pingMs: typeof row.pingMs === "number" ? row.pingMs : null,
        downMbps: typeof row.downMbps === "number" ? row.downMbps : null,
        upMbps: typeof row.upMbps === "number" ? row.upMbps : null,
        at,
      });
    }
    if (out.length > 0) return out.slice(-SPEED_HISTORY_MAX);
  }
  const last = config.lastResult;
  if (last !== null && typeof last === "object") {
    const row = last as Record<string, unknown>;
    if (typeof row.at === "number") {
      return [
        {
          pingMs: typeof row.pingMs === "number" ? row.pingMs : null,
          downMbps: typeof row.downMbps === "number" ? row.downMbps : null,
          upMbps: typeof row.upMbps === "number" ? row.upMbps : null,
          at: row.at,
        },
      ];
    }
  }
  return [];
}
