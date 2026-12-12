/** TLS certificate probes pin the checked IP and cache each host and port separately. */

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { connect as tlsConnect } from "node:tls";
import { assertAddressAllowed } from "@/lib/ssrf";

/** Certificate lifetimes change daily, not per poll: one lookup per endpoint per hour is plenty. */
const CERT_CACHE_MS = 3_600_000;
const certCache = new Map<string, { days: number | null; at: number }>();

/**
 * Days left on the TLS certificate of an https address, or null. The host is resolved and every
 * address checked against the SSRF rules first, exactly as the HTTP check itself is guarded;
 * the certificate is only read (expiry), never trusted for a request.
 */
export async function certDaysLeft(rawUrl: string): Promise<number | null> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const port = url.port ? Number(url.port) : 443;
  const cacheKey = `${host}:${port}`;
  const cached = certCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CERT_CACHE_MS) return cached.days;

  let days: number | null = null;
  try {
    const records = await lookup(host, { all: true });
    for (const record of records) assertAddressAllowed(record.address, host);
    const address = records[0]?.address;
    if (!address) return null;
    days = await new Promise<number | null>((resolve) => {
      const socket = tlsConnect(
        {
          host: address,
          port,
          servername: isIP(host) ? undefined : host,
          rejectUnauthorized: false,
          timeout: 5000,
        },
        () => {
          const expiry = Date.parse(socket.getPeerCertificate().valid_to ?? "");
          socket.end();
          resolve(Number.isFinite(expiry) ? Math.ceil((expiry - Date.now()) / 86_400_000) : null);
        },
      );
      socket.on("error", () => resolve(null));
      socket.on("timeout", () => {
        socket.destroy();
        resolve(null);
      });
    });
  } catch {
    days = null;
  }
  certCache.set(cacheKey, { days, at: Date.now() });
  return days;
}
