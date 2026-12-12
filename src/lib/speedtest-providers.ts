/** Provider adapters resolve only validated HTTP(S) nodes; every transfer uses the SSRF guard. */
import { httpRequest } from "@/lib/http";
import type { SpeedSelection } from "@/lib/speedtest-config";

export interface SpeedServer {
  id: string;
  name: string;
  url: string;
  pingUrl: string;
  downloadUrl: string;
  uploadUrl: string;
}
const CATALOG = "https://librespeed.org/backend-servers/servers.php?https=true";
let cached: { at: number; servers: SpeedServer[] } | null = null;
let loading: Promise<SpeedServer[]> | null = null;

function safeUrl(value: string): URL {
  const url = new URL(value.startsWith("//") ? `https:${value}` : value);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    value.length > 2048
  )
    throw new Error("Invalid speed server URL");
  return url;
}
function endpoint(base: URL, path: string): string {
  const url = safeUrl(new URL(path, base).toString());
  if (url.origin !== base.origin) throw new Error("Speed server endpoints must share their origin");
  return url.toString();
}
export function normalizeSpeedServers(raw: unknown): SpeedServer[] {
  if (!Array.isArray(raw)) throw new Error("Invalid LibreSpeed catalogue");
  const servers = new Map<string, SpeedServer>();
  for (const entry of raw.slice(0, 100)) {
    if (!entry || typeof entry !== "object") continue;
    const r = entry as Record<string, unknown>;
    if (
      (typeof r.id !== "number" && typeof r.id !== "string") ||
      typeof r.name !== "string" ||
      typeof r.server !== "string"
    )
      continue;
    try {
      const base = safeUrl(`${r.server.replace(/\/$/, "")}/`);
      const id = String(r.id);
      if (!id || id.length > 128 || id === "auto" || id === "custom") continue;
      servers.set(id, {
        id,
        name: r.name.slice(0, 240),
        url: base.toString(),
        pingUrl: endpoint(base, typeof r.pingURL === "string" ? r.pingURL : "empty.php"),
        downloadUrl: endpoint(base, typeof r.dlURL === "string" ? r.dlURL : "garbage.php"),
        uploadUrl: endpoint(base, typeof r.ulURL === "string" ? r.ulURL : "empty.php"),
      });
    } catch {
      /* Invalid external entries never become request targets. */
    }
  }
  if (!servers.size) throw new Error("LibreSpeed catalogue is empty");
  return [...servers.values()];
}
export async function listSpeedServers(): Promise<SpeedServer[]> {
  if (cached && Date.now() - cached.at < 3600_000) return cached.servers;
  loading ??= (async () => {
    const res = await httpRequest(CATALOG, { timeoutMs: 10_000, maxBytes: 512 * 1024 });
    if (res.status !== 200) throw new Error("LibreSpeed catalogue unavailable");
    const servers = normalizeSpeedServers(JSON.parse(res.text));
    cached = { at: Date.now(), servers };
    return servers;
  })().finally(() => {
    loading = null;
  });
  return loading;
}
export async function probeSpeedServer(server: SpeedServer, timeoutMs = 3000): Promise<number> {
  const url = new URL(server.pingUrl);
  url.searchParams.set("r", String(Date.now()));
  const start = performance.now();
  const res = await httpRequest(url.toString(), {
    timeoutMs,
    maxBytes: 1024,
    maxRedirects: 0,
    headers: { "cache-control": "no-cache" },
  });
  // PHP's empty.php commonly keeps the default text/html content type with an empty body.
  if (res.status !== 200 || res.body.length !== 0)
    throw new Error("Speed server did not return a probe response");
  return performance.now() - start;
}
export async function resolveSpeedServer(selection: SpeedSelection): Promise<SpeedServer> {
  if (selection.provider !== "librespeed")
    return {
      id: "auto",
      name: "Cloudflare",
      url: "https://speed.cloudflare.com/",
      pingUrl: "https://speed.cloudflare.com/__down?bytes=0",
      downloadUrl: "https://speed.cloudflare.com/__down",
      uploadUrl: "https://speed.cloudflare.com/__up",
    };
  if (selection.serverId === "custom") {
    const base = safeUrl(`${(selection.serverUrl ?? "").replace(/\/$/, "")}/`);
    return {
      id: "custom",
      name: base.host,
      url: base.toString(),
      pingUrl: endpoint(base, "empty.php"),
      downloadUrl: endpoint(base, "garbage.php"),
      uploadUrl: endpoint(base, "empty.php"),
    };
  }
  const servers = await listSpeedServers();
  if (selection.serverId && selection.serverId !== "auto") {
    const selected = servers.find((server) => server.id === selection.serverId);
    if (!selected) throw new Error("Selected LibreSpeed server is no longer available");
    return selected;
  }
  // Bounded parallel probes carry only tiny bodies, not simultaneous throughput measurements.
  const candidates: { server: SpeedServer; ms: number }[] = [];
  for (let offset = 0; offset < servers.length; offset += 4) {
    await Promise.all(
      servers.slice(offset, offset + 4).map(async (server) => {
        try {
          candidates.push({ server, ms: await probeSpeedServer(server, 2000) });
        } catch {
          /* Try the other nodes. */
        }
      }),
    );
  }
  candidates.sort((a, b) => a.ms - b.ms);
  // An empty ping can work while the download handler is broken. Validate the nearest
  // candidates sequentially so the automatic choice can actually transfer test data.
  for (const { server } of candidates.slice(0, 3)) {
    try {
      const url = new URL(server.downloadUrl);
      url.searchParams.set("ckSize", "1");
      url.searchParams.set("r", String(Date.now()));
      const res = await httpRequest(url.toString(), {
        timeoutMs: 5000,
        maxBytes: 1024 * 1024 + 1024,
        maxRedirects: 0,
        headers: { "accept-encoding": "identity", "cache-control": "no-cache" },
      });
      if (
        res.status === 200 &&
        res.body.length === 1024 * 1024 &&
        !res.headers.get("content-type")?.includes("text/html")
      )
        return server;
    } catch {
      /* Try the next nearest candidate. */
    }
  }
  throw new Error("No usable LibreSpeed server is reachable");
}
