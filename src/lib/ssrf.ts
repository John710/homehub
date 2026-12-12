import dns from "node:dns/promises";
import net from "node:net";
import { allowedHosts, env } from "@/lib/env";

/**
 * SSRF protection for the `api` widget and infra providers.
 *
 * Rules (section 9 of the plan):
 *  - loopback, link-local, cloud metadata (169.254.169.254) are always blocked;
 *  - private (RFC1918) and CGNAT addresses are blocked while
 *    ALLOW_PRIVATE_NETWORKS=false and the address/host is not in ALLOWED_HOSTS.
 */

export class SsrfError extends Error {
  /** Message key under `errors.*`, translated by the route handler for the response. */
  code?: string;
  params?: Record<string, string | number>;
  constructor(message: string, code?: string, params?: Record<string, string | number>) {
    super(message);
    this.name = "SsrfError";
    this.code = code;
    this.params = params;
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
  if (a === 169 && b === 254) return "linklocal"; // includes 169.254.169.254 (metadata)
  if (a === 10) return "private";
  if (a === 172 && b >= 16 && b <= 31) return "private";
  if (a === 192 && b === 168) return "private";
  if (a === 100 && b >= 64 && b <= 127) return "cg"; // CGNAT 100.64.0.0/10
  if (a >= 224) return "reserved";
  return "public";
}

/**
 * Expands IPv6 (including the compressed `::` form) into 8 groups of 16 bits.
 * Returns null if the address is malformed.
 */
function expandIpv6(addr: string): string[] | null {
  let zone = addr.split("%")[0];
  // Mixed form like ::ffff:192.168.50.7 — convert the tail to hex.
  if (zone.includes(".")) {
    const lastColon = zone.lastIndexOf(":");
    const v4 = lastColon === -1 ? "" : zone.slice(lastColon + 1);
    if (!net.isIPv4(v4)) return null;
    const [a, b, c, d] = v4.split(".").map(Number);
    zone = `${zone.slice(0, lastColon + 1)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = zone.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  if (halves.length === 1 && head.length !== 8) return null;
  const missing = 8 - head.length - tail.length;
  if (missing < 0) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (groups.length !== 8) return null;
  if (groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.map((g) => g.padStart(4, "0"));
}

/**
 * IPv4 address embedded in IPv6: `::ffff:a.b.c.d` (IPv4-mapped) and
 * `2002::/16` (6to4). Otherwise null. Without this `::ffff:127.0.0.1` looked
 * like a public address and bypassed the loopback check.
 */
function embeddedIpv4(groups: string[]): string | null {
  const hex = groups.join("");
  const isMapped = hex.startsWith("00000000000000000000ffff");
  const is6to4 = hex.startsWith("2002");
  if (!isMapped && !is6to4) return null;
  const offset = isMapped ? 24 : 4;
  const octets = [0, 2, 4, 6].map((i) =>
    Number.parseInt(hex.slice(offset + i, offset + i + 2), 16),
  );
  if (octets.some((o) => !Number.isInteger(o))) return null;
  return octets.join(".");
}

function classifyIpv6(addr: string): IpClass {
  const groups = expandIpv6(addr);
  if (!groups) return "reserved";
  const embedded = embeddedIpv4(groups);
  if (embedded) return classifyIpv4(embedded);
  const first = Number.parseInt(groups[0], 16);
  const second = Number.parseInt(groups[1], 16);
  if (first === 0 && groups.slice(1).every((g) => g === "0000")) return "loopback"; // ::
  if (first === 0 && groups.slice(1, 7).every((g) => g === "0000") && groups[7] === "0001") {
    return "loopback"; // ::1
  }
  if ((first & 0xffc0) === 0xfe80) return "linklocal"; // fe80::/10
  if ((first & 0xfe00) === 0xfc00) return "private"; // fc00::/7 (ULA)
  if ((first & 0xff00) === 0xff00) return "reserved"; // ff00::/8 (multicast)
  if (first === 0x2001 && second === 0x0db8) return "reserved"; // 2001:db8::/32
  return "public";
}

function classifyIp(addr: string): IpClass {
  const normalized = addr.split("%")[0]; // strip the zone id from IPv6
  if (net.isIPv4(normalized)) return classifyIpv4(normalized);
  if (net.isIPv6(normalized)) return classifyIpv6(normalized);
  return "reserved";
}

/** Address width: 32 for IPv4, 128 for IPv6, null — not an address. */
function addrBits(addr: string): number | null {
  const normalized = addr.split("%")[0];
  if (net.isIPv4(normalized)) return 32;
  if (net.isIPv6(normalized)) return 128;
  return null;
}

function addrToBigInt(addr: string): bigint | null {
  const normalized = addr.split("%")[0];
  if (net.isIPv4(normalized)) {
    const [a, b, c, d] = normalized.split(".").map(Number);
    return (BigInt(a) << 24n) | (BigInt(b) << 16n) | (BigInt(c) << 8n) | BigInt(d);
  }
  if (!net.isIPv6(normalized)) return null;
  const groups = expandIpv6(normalized);
  if (!groups) return null;
  let value = 0n;
  for (const g of groups) value = (value << 16n) | BigInt(Number.parseInt(g, 16));
  return value;
}

function ipInCidr(addr: string, cidr: string): boolean {
  const [base, prefixStr] = cidr.split("/");
  const prefix = Number(prefixStr);
  if (!base || !Number.isInteger(prefix) || prefix < 0) return false;
  const bits = addrBits(addr);
  const baseBits = addrBits(base);
  // Addresses of the same family can only be compared: IPv4 and IPv6 have different widths.
  if (bits === null || baseBits === null || bits !== baseBits || prefix > bits) return false;
  const a = addrToBigInt(addr);
  const b = addrToBigInt(base);
  if (a === null || b === null) return false;
  const shift = BigInt(bits - prefix);
  return a >> shift === b >> shift;
}

/** IPv4 embedded in an IPv6 address (::ffff:a.b.c.d, 2002::/16), or null. */
function embeddedIpv4Of(addr: string): string | null {
  const normalized = addr.split("%")[0];
  if (!net.isIPv6(normalized)) return null;
  const groups = expandIpv6(normalized);
  return groups ? embeddedIpv4(groups) : null;
}

/** Check an address against ALLOWED_HOSTS (hosts or CIDR subnets). */
function isAllowed(addr: string, hostname: string): boolean {
  // ::ffff:a.b.c.d — the same host as a.b.c.d, so an IPv4 subnet
  // from ALLOWED_HOSTS must also match such an address form.
  const embedded = embeddedIpv4Of(addr);
  for (const entry of allowedHosts) {
    if (entry === hostname) return true;
    if (entry.includes("/")) {
      if (ipInCidr(addr, entry)) return true;
      if (embedded && ipInCidr(embedded, entry)) return true;
    } else if (entry === addr || entry === embedded) {
      return true;
    }
  }
  return false;
}

/**
 * Checks a URL for validity. Throws SsrfError if the address is forbidden.
 */
export async function assertUrlAllowed(urlStr: string): Promise<void> {
  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new SsrfError("Invalid URL", "invalidUrl");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SsrfError(`Protocol is not allowed: ${parsed.protocol}`, "protocolNotAllowed", {
      protocol: parsed.protocol,
    });
  }
  // URL.hostname for IPv6 literals comes in brackets: [::1] → ::1
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");

  let addresses: string[];
  if (net.isIP(hostname)) {
    addresses = [hostname];
  } else {
    try {
      addresses = (await dns.lookup(hostname, { all: true })).map((r) => r.address);
    } catch {
      throw new SsrfError(`Could not resolve host ${hostname}`, "hostResolveFailed", { hostname });
    }
  }
  if (addresses.length === 0) {
    throw new SsrfError(`Host ${hostname} does not resolve to an address`, "hostNoAddress", {
      hostname,
    });
  }

  for (const addr of addresses) {
    assertAddressAllowed(addr, hostname);
  }
}

/** Resolve once, validate every answer, then return an IP that a socket can pin. */
export async function resolveAllowedAddress(hostname: string): Promise<string> {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const addresses = net.isIP(host)
    ? [host]
    : (await dns.lookup(host, { all: true })).map((entry) => entry.address);
  if (!addresses.length)
    throw new SsrfError("Host has no addresses", "hostNoAddress", { hostname: host });
  for (const address of addresses) assertAddressAllowed(address, host);
  return addresses[0];
}

/**
 * Check of an already resolved address — without DNS.
 *
 * Called by the resolver in lib/http.ts at connect time:
 * exactly the address the TCP connection will use is checked, so the
 * DNS-rebinding window (the check and the request resolve the name separately) is closed.
 */
export function assertAddressAllowed(addr: string, hostname: string): void {
  const cls = classifyIp(addr);
  if (cls === "loopback" || cls === "linklocal") {
    throw new SsrfError(`Address ${addr} is blocked (loopback/link-local)`, "addressBlocked", {
      addr,
    });
  }
  if (
    (cls === "private" || cls === "cg") &&
    !env.ALLOW_PRIVATE_NETWORKS &&
    !isAllowed(addr, hostname)
  ) {
    throw new SsrfError(
      `Address ${addr} is private. Enable ALLOW_PRIVATE_NETWORKS or add it to ALLOWED_HOSTS`,
      "addressPrivate",
      { addr },
    );
  }
}
