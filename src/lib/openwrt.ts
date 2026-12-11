/**
 * HomeHub — pure OpenWrt board shapes (the ubus client lives in lib/openwrt-api.ts).
 */

export interface OpenwrtBoard {
  hostname: string;
  model: string;
  /** Seconds since boot, when the router reports it. */
  uptime: number | null;
}

function recordOf(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Pure: the board/system info section of an overview from raw ubus answers. */
export function normalizeOpenwrtBoard(boardRaw: unknown, infoRaw: unknown): OpenwrtBoard {
  const board = recordOf(boardRaw);
  const info = recordOf(infoRaw);
  return {
    hostname: str(board.hostname),
    model: str(board.model),
    uptime: num(info.uptime),
  };
}
