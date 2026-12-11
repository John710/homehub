/**
 * HomeHub — server-side Proxmox requests through a connection (the widget's data source).
 */

import type { integrationConnection } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { httpRequest } from "@/lib/http";
import {
  normalizeProxmoxResources,
  type ProxmoxResource,
  proxmoxAuthorization,
} from "@/lib/proxmox";
import { safeJson } from "@/lib/tenant";

type ConnectionRow = typeof integrationConnection.$inferSelect;

/** Node and guest list of the cluster behind a Proxmox connection. */
export async function fetchProxmoxResources(conn: ConnectionRow): Promise<ProxmoxResource[]> {
  const extra = safeJson(conn.extraJson);
  const headerName =
    typeof extra.headerName === "string" && extra.headerName ? extra.headerName : "Authorization";
  const secret = conn.secretBlob ? decryptSecret(conn.secretBlob) : "";
  const tokenId = typeof extra.tokenId === "string" ? extra.tokenId.trim() : "";
  const legacyUser = typeof extra.tokenUser === "string" ? extra.tokenUser.trim() : "";
  const tokenOwner = tokenId.includes("!")
    ? tokenId
    : legacyUser && tokenId
      ? `${legacyUser}!${tokenId}`
      : tokenId;
  const target = new URL("/api2/json/cluster/resources", conn.baseUrl).toString();
  const res = await httpRequest(target, {
    headers: { [headerName]: proxmoxAuthorization(secret, tokenOwner || undefined) },
    timeoutMs: 12_000,
    maxBytes: 1024 * 1024,
    insecureTls: extra.allowInsecureTls === true,
  });
  if (res.status >= 400) {
    throw new Error(`Proxmox HTTP ${res.status}`);
  }
  const parsed = JSON.parse(res.text || "{}") as { data?: unknown };
  return normalizeProxmoxResources(parsed.data);
}
