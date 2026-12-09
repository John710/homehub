import dns from "node:dns/promises";
import net from "node:net";
import { allowedHosts, env } from "@/lib/env";

/**
 * Защита от SSRF для виджета `api` и infra-провайдеров.
 *
 * Правила (раздел 9 плана):
 *  - loopback, link-local, cloud metadata (169.254.169.254) блокируются всегда;
 *  - приватные (RFC1918) и CGNAT-адреса блокируются, пока
 *    ALLOW_PRIVATE_NETWORKS=false и адрес/хост не в ALLOWED_HOSTS.
 */

export class SsrfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SsrfError";
  }
}

type IpClass = "loopback" | "linklocal" | "private" | "cg" | "public" | "reserved";

function classifyIpv4(addr: string): IpClass {
  const parts = addr.split(".").map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
    return "reserved";
  }
  const [a, b] = parts;
  if (a === 0 || a === 127) return "loopback";
  if (a === 169 && b === 254) return "linklocal"; // включает 169.254.169.254 (metadata)
  if (a === 10) return "private";
  if (a === 172 && b >= 16 && b <= 31) return "private";
  if (a === 192 && b === 168) return "private";
  if (a === 100 && b >= 64 && b <= 127) return "cg"; // CGNAT 100.64.0.0/10
  if (a >= 224) return "reserved";
  return "public";
}

function classifyIpv6(addr: string): IpClass {
  const lower = addr.toLowerCase();
  if (lower === "::1" || lower === "::") return "loopback";
  if (lower.startsWith("fe80")) return "linklocal";
  if (lower.startsWith("fc") || lower.startsWith("fd")) return "private"; // ULA fc00::/7
  if (lower.startsWith("ff")) return "reserved"; // multicast
  if (lower.startsWith("2001:db8")) return "reserved"; // documentation
  return "public";
}

function classifyIp(addr: string): IpClass {
  const normalized = addr.split("%")[0]; // убрать zone id у IPv6
  if (net.isIPv4(normalized)) return classifyIpv4(normalized);
  if (net.isIPv6(normalized)) return classifyIpv6(normalized);
  return "reserved";
}

/** Проверка адреса против ALLOWED_HOSTS (хосты или подсети CIDR). */
function isAllowed(addr: string, hostname: string): boolean {
  for (const entry of allowedHosts) {
    if (entry === hostname) return true;
    if (entry.includes("/")) {
      if (ipInCidr(addr, entry)) return true;
    } else if (entry === addr) {
      return true;
    }
  }
  return false;
}

function ipInCidr(addr: string, cidr: string): boolean {
  const [base, prefixStr] = cidr.split("/");
  const prefix = Number(prefixStr);
  if (!base || !Number.isInteger(prefix)) return false;
  const a = addrToBigInt(addr);
  const b = addrToBigInt(base);
  if (a === null || b === null) return false;
  const bits = a > 0xffffffffffffffffn ? 128n : 32n;
  const shift = bits - BigInt(prefix);
  return (a >> shift) === (b >> shift);
}

function addrToBigInt(addr: string): bigint | null {
  const normalized = addr.split("%")[0];
  if (net.isIPv4(normalized)) {
    const [a, b, c, d] = normalized.split(".").map(Number);
    return (BigInt(a) << 24n) | (BigInt(b) << 16n) | (BigInt(c) << 8n) | BigInt(d);
  }
  if (net.isIPv6(normalized)) {
    const groups = normalized.split(":").filter((g) => g !== "" && g !== "0");
    if (groups.length === 0) return 0n;
    const parts = groups.flatMap((g) => (g.length === 4 ? [g] : g.padStart(4, "0").match(/.{1,2}/g) ?? []));
    let value = 0n;
    for (const hex of parts) value = (value << 8n) | BigInt(parseInt(hex, 16));
    return value;
  }
  return null;
}

/**
 * Проверяет URL на допустимость. Бросает SsrfError, если адрес запрещён.
 */
export async function assertUrlAllowed(urlStr: string): Promise<void> {
  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new SsrfError("Некорректный URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SsrfError(`Протокол не разрешён: ${parsed.protocol}`);
  }
  const hostname = parsed.hostname.toLowerCase();
  const addresses = net.isIP(hostname)
    ? [hostname]
    : (await dns.lookup(hostname, { all: true })).map((r) => r.address);

  for (const addr of addresses) {
    const cls = classifyIp(addr);
    if (cls === "loopback" || cls === "linklocal") {
      throw new SsrfError(`Адрес ${addr} запрещён (loopback/link-local)`);
    }
    if ((cls === "private" || cls === "cg") && !env.ALLOW_PRIVATE_NETWORKS && !isAllowed(addr, hostname)) {
      throw new SsrfError(
        `Адрес ${addr} приватный. Включите ALLOW_PRIVATE_NETWORKS или добавьте его в ALLOWED_HOSTS`,
      );
    }
  }
}
