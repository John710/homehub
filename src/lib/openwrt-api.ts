/**
 * HomeHub — the OpenWrt client: ubus over JSON-RPC behind a LuCI session login.
 *
 * The connection's secret is the root password (the username rides in the connection's
 * extras, as the basic-auth preset stores it). One login serves the handful of calls a
 * poll makes: board info, system info and the DHCP leases the widget (and the new-device
 * notification watcher) read.
 */

import type { integrationConnection } from "@/db/schema";
import { connectionJson } from "@/lib/connection-http";
import { decryptSecret } from "@/lib/crypto";
import { type DhcpLease, parseDhcpLeases } from "@/lib/notify-rules";
import { normalizeOpenwrtBoard, type OpenwrtBoard } from "@/lib/openwrt";
import { safeJson } from "@/lib/tenant";

type ConnectionRow = typeof integrationConnection.$inferSelect;

export interface OpenwrtOverview {
  board: OpenwrtBoard;
  leases: DhcpLease[];
}

function recordOf(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

async function ubusLogin(conn: ConnectionRow): Promise<string> {
  if (!conn.secretBlob) throw new Error("OpenWrt connection has no password");
  const password = decryptSecret(conn.secretBlob);
  const extra = safeJson(conn.extraJson);
  const username = typeof extra.username === "string" && extra.username ? extra.username : "root";
  const login = await connectionJson<{ result?: [number, { ubus_rpc_session?: string }] }>(
    conn,
    "/ubus",
    "POST",
    256 * 1024,
    JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "call",
      // rpcd rejects a null session with a JSON-RPC parse error; the zero session is the
      // documented pre-login placeholder.
      params: ["00000000000000000000000000000000", "session", "login", { username, password }],
    }),
  );
  const session = login?.result?.[1]?.ubus_rpc_session;
  if (login?.result?.[0] !== 0 || !session) throw new Error("OpenWrt login refused");
  return session;
}

async function ubusCall(
  conn: ConnectionRow,
  session: string,
  id: number,
  object: string,
  method: string,
  params: Record<string, unknown> = {},
): Promise<unknown> {
  const answer = await connectionJson<{ result?: [number, unknown] }>(
    conn,
    "/ubus",
    "POST",
    512 * 1024,
    JSON.stringify({
      jsonrpc: "2.0",
      id,
      method: "call",
      params: [session, object, method, params],
    }),
  );
  if (answer?.result?.[0] !== 0 || answer.result.length < 2) throw new Error("OpenWrt RPC refused");
  return answer.result[1];
}

/** DHCP leases of the router (what the new-device watcher tracks). */
export async function fetchOpenwrtLeases(conn: ConnectionRow): Promise<DhcpLease[]> {
  const session = await ubusLogin(conn);
  const leases = await ubusCall(conn, session, 2, "luci-rpc", "getDHCPLeases");
  return parseDhcpLeases(recordOf(leases).dhcp_leases);
}

/** Board info and DHCP leases in one login, for the widget. */
export async function fetchOpenwrtOverview(conn: ConnectionRow): Promise<OpenwrtOverview> {
  const session = await ubusLogin(conn);
  const [boardRaw, infoRaw, leasesRaw] = await Promise.all([
    ubusCall(conn, session, 2, "system", "board"),
    ubusCall(conn, session, 3, "system", "info"),
    ubusCall(conn, session, 4, "luci-rpc", "getDHCPLeases"),
  ]);
  return {
    board: normalizeOpenwrtBoard(boardRaw, infoRaw),
    leases: parseDhcpLeases(recordOf(leasesRaw).dhcp_leases),
  };
}
