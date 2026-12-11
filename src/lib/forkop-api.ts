/**
 * HomeHub — the Forkop side of the OpenWrt widget, over sing-box's Clash API.
 *
 * Forkop (the owner's UCI-driven sing-box generator on the router) publishes its outbound
 * groups through the Clash API on the router's port 9090. The widget reads the selector
 * group (StressKVN-out by default): its current choice, every protocol it can switch to,
 * and each one's last measured delay — then switches by PUTting the choice back. The
 * connection only contributes the router's host; its password is never involved here.
 */

import type { integrationConnection } from "@/db/schema";
import { HttpError, httpRequest } from "@/lib/http";

type ConnectionRow = typeof integrationConnection.$inferSelect;

export interface ForkopOption {
  name: string;
  type: string;
  /** Last measured delay in ms (the urltest history), or null when never measured. */
  delay: number | null;
  current: boolean;
}

export interface ForkopState {
  group: string;
  current: string;
  /** The current option's last delay, when it has one. */
  currentDelay: number | null;
  options: ForkopOption[];
}

interface RawProxy {
  type?: unknown;
  now?: unknown;
  all?: unknown;
  history?: unknown;
}

function lastDelay(proxy: RawProxy | undefined): number | null {
  const history = proxy?.history;
  if (!Array.isArray(history) || history.length === 0) return null;
  const last = history[history.length - 1] as { delay?: unknown } | null;
  const delay = last?.delay;
  return typeof delay === "number" && Number.isFinite(delay) && delay >= 0 ? delay : null;
}

function clashUrl(conn: ConnectionRow, port: number, path: string): string {
  const url = new URL(conn.baseUrl);
  url.protocol = "http:";
  url.port = String(port);
  url.pathname = path;
  url.search = "";
  return url.toString();
}

/** The selector group's options with current choice and per-option delays. */
export async function fetchForkopState(
  conn: ConnectionRow,
  port: number,
  group: string,
): Promise<ForkopState> {
  const res = await httpRequest(clashUrl(conn, port, "/proxies"), {
    timeoutMs: 8000,
    maxBytes: 1024 * 1024,
  });
  if (res.status >= 400) throw new HttpError(502, `Clash API HTTP ${res.status}`);
  const parsed = JSON.parse(res.text || "{}") as { proxies?: Record<string, RawProxy> };
  const proxies = parsed.proxies ?? {};
  const selected = proxies[group];
  if (!selected) throw new Error(`Proxy group ${group} not found`);

  const current = typeof selected.now === "string" ? selected.now : "";
  const members = Array.isArray(selected.all)
    ? selected.all.filter((name): name is string => typeof name === "string")
    : [];
  const options: ForkopOption[] = members.map((name) => {
    const proxy = proxies[name];
    return {
      name,
      type: typeof proxy?.type === "string" ? proxy.type : "",
      delay: lastDelay(proxy),
      current: name === current,
    };
  });
  return {
    group,
    current,
    currentDelay: lastDelay(proxies[current]) ?? lastDelay(selected),
    options,
  };
}

/** Forces the selector onto one of its options (validated against the live group first). */
export async function switchForkopProxy(
  conn: ConnectionRow,
  port: number,
  group: string,
  name: string,
): Promise<void> {
  const state = await fetchForkopState(conn, port, group);
  if (!state.options.some((option) => option.name === name)) {
    throw new Error("Option is not part of the group");
  }
  const res = await httpRequest(clashUrl(conn, port, `/proxies/${encodeURIComponent(group)}`), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name }),
    timeoutMs: 8000,
  });
  if (res.status >= 400) throw new HttpError(502, `Clash API HTTP ${res.status}`);
}
