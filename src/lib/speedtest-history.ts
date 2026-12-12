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
  provider?: "cloudflare" | "librespeed";
  serverId?: string;
  serverName?: string;
  serverUrl?: string;
}

export const SPEED_HISTORY_MAX = 50;

/** Graphs and averages compare one provider and one actual node, including custom backend paths. */
export function speedHistoryForSelection(
  history: StoredSpeedResult[],
  selection: { provider?: string; serverId?: string; serverUrl?: string },
): StoredSpeedResult[] {
  const provider = selection.provider ?? "cloudflare";
  const normalized = (value: string) => {
    try {
      return new URL(`${value.replace(/\/$/, "")}/`).toString();
    } catch {
      return value;
    }
  };
  const matching = history.filter((row) => {
    if ((row.provider ?? "cloudflare") !== provider) return false;
    if (provider !== "librespeed" || !selection.serverId || selection.serverId === "auto")
      return true;
    if (row.serverId !== selection.serverId) return false;
    return (
      selection.serverId !== "custom" ||
      normalized(row.serverUrl ?? "") === normalized(selection.serverUrl ?? "")
    );
  });
  const latest = matching.at(-1);
  if (!latest) return [];
  const identity = (row: StoredSpeedResult) =>
    `${row.provider ?? "cloudflare"}|${row.serverId ?? "auto"}|${normalized(row.serverUrl ?? "https://speed.cloudflare.com/")}`;
  return matching.filter((row) => identity(row) === identity(latest));
}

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
        ...(row.provider === "cloudflare" || row.provider === "librespeed"
          ? { provider: row.provider }
          : {}),
        ...(typeof row.serverId === "string" ? { serverId: row.serverId } : {}),
        ...(typeof row.serverName === "string" ? { serverName: row.serverName } : {}),
        ...(typeof row.serverUrl === "string" ? { serverUrl: row.serverUrl } : {}),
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
          ...(row.provider === "cloudflare" || row.provider === "librespeed"
            ? { provider: row.provider }
            : {}),
          ...(typeof row.serverId === "string" ? { serverId: row.serverId } : {}),
          ...(typeof row.serverName === "string" ? { serverName: row.serverName } : {}),
          ...(typeof row.serverUrl === "string" ? { serverUrl: row.serverUrl } : {}),
        },
      ];
    }
  }
  return [];
}
