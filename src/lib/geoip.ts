/** Optional IPinfo Lite lookup. User files live in the data volume, never in the image. */
import { createHash, randomUUID } from "node:crypto";
import { promises as fs, type Stats } from "node:fs";
import { isIP } from "node:net";
import path from "node:path";
import { type Response as MmdbResponse, Reader } from "maxmind";
import { type GeoDatabaseStatus, MAX_GEOIP_BYTES } from "@/lib/geoip-types";
import { dataDir } from "@/lib/uploads";

export interface GeoInfo {
  country: string;
  /** Normalized ASN, including the AS prefix. */
  asn: string;
  asName: string;
}

const EMPTY: GeoInfo = { country: "", asn: "", asName: "" };
const readers = new Map<
  string,
  { fingerprint: string; reader: Promise<Reader<MmdbResponse> | null> }
>();

export class GeoDatabaseError extends Error {
  readonly code: "GEOIP_INVALID" | "TOO_LARGE";
  constructor(code: "GEOIP_INVALID" | "TOO_LARGE") {
    super(code);
    this.code = code;
  }
}

/** Hashing gives each connection a server-assigned basename, regardless of its ID syntax. */
function databasePath(connectionId: string): string {
  const name = createHash("sha256").update(connectionId).digest("hex");
  return path.join(dataDir(), "geoip", `${name}.mmdb`);
}

function missing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | null)?.code === "ENOENT";
}

/** Decode only the chosen IPinfo schema, without accepting legacy provider fields. */
export function normalizeGeoInfo(value: unknown): GeoInfo {
  if (!value || typeof value !== "object") return EMPTY;
  const row = value as Record<string, unknown>;
  const country = typeof row.country_code === "string" ? row.country_code.toUpperCase() : "";
  const rawAsn = typeof row.asn === "string" ? row.asn.toUpperCase() : "";
  const digits = rawAsn.replace(/^AS/, "");
  const validAsn = /^\d{1,10}$/.test(digits) && Number(digits) > 0 && Number(digits) <= 0xffffffff;
  return {
    country: /^[A-Z]{2}$/.test(country) ? country : "",
    asn: validAsn ? `AS${Number(digits)}` : "",
    asName: typeof row.as_name === "string" ? row.as_name.trim().slice(0, 512) : "",
  };
}

function validatedReader(bytes: Buffer): Reader<MmdbResponse> {
  if (bytes.length > MAX_GEOIP_BYTES) throw new GeoDatabaseError("TOO_LARGE");
  try {
    const reader = new Reader<MmdbResponse>(bytes);
    const metadata = reader.metadata;
    if (
      !/ipinfo.*lite/i.test(metadata.databaseType) ||
      metadata.ipVersion !== 6 ||
      !Number.isFinite(metadata.buildEpoch.getTime())
    )
      throw new Error("Wrong database");
    for (const address of ["1.1.1.1", "2606:4700:4700::1111"]) {
      const info = normalizeGeoInfo(reader.get(address));
      if (!info.country || !info.asn || !info.asName) throw new Error("Wrong fields");
    }
    return reader;
  } catch (error) {
    if (error instanceof GeoDatabaseError) throw error;
    throw new GeoDatabaseError("GEOIP_INVALID");
  }
}

async function load(connectionId: string) {
  const file = databasePath(connectionId);
  let stat: Stats;
  try {
    stat = await fs.stat(file);
  } catch (error) {
    if (!missing(error)) throw error;
    readers.delete(connectionId);
    return null;
  }
  const fingerprint = `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
  let cached = readers.get(connectionId);
  if (!cached || cached.fingerprint !== fingerprint) {
    cached = {
      fingerprint,
      reader:
        stat.size > MAX_GEOIP_BYTES
          ? Promise.resolve(null)
          : fs
              .readFile(file)
              .then(validatedReader)
              .catch(() => null),
    };
  }
  // Two readers bound retained database buffers even with many CrowdSec connections.
  readers.delete(connectionId);
  readers.set(connectionId, cached);
  while (readers.size > 2) readers.delete(readers.keys().next().value as string);
  return { reader: await cached.reader, stat };
}

export async function geoDatabaseStatus(connectionId: string): Promise<GeoDatabaseStatus> {
  const value = await load(connectionId);
  return {
    present: value !== null,
    available: Boolean(value?.reader),
    size: value?.stat.size ?? 0,
    databaseDate: value?.reader?.metadata.buildEpoch.toISOString() ?? null,
    modifiedAt: value?.stat.mtimeMs ?? null,
  };
}

/** Validate before touching the old file; atomic rename never exposes a partial database. */
export async function replaceGeoDatabase(connectionId: string, bytes: Buffer): Promise<void> {
  validatedReader(bytes);
  const file = databasePath(connectionId);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporary, bytes, { flag: "wx", mode: 0o600 });
    await fs.rename(temporary, file);
    readers.delete(connectionId);
  } finally {
    await fs.unlink(temporary).catch((error: unknown) => {
      if (!missing(error)) throw error;
    });
  }
}

export async function removeGeoDatabase(connectionId: string): Promise<void> {
  await fs.unlink(databasePath(connectionId)).catch((error: unknown) => {
    if (!missing(error)) throw error;
  });
  readers.delete(connectionId);
}

/** Resolve the file once per decision snapshot, not once for every ban in a large stream. */
export async function createGeoLookup(connectionId: string): Promise<(ip: string) => GeoInfo> {
  let reader: Reader<MmdbResponse> | null;
  try {
    reader = (await load(connectionId))?.reader ?? null;
  } catch {
    return () => EMPTY;
  }
  if (!reader) return () => EMPTY;
  return (input) => {
    const [address = "", prefix, extra] = input.trim().split("/");
    const version = isIP(address);
    if (
      !version ||
      extra !== undefined ||
      (prefix !== undefined &&
        (!/^\d+$/.test(prefix) || Number(prefix) > (version === 4 ? 32 : 128)))
    )
      return EMPTY;
    try {
      return normalizeGeoInfo(reader.get(address));
    } catch {
      return EMPTY;
    }
  };
}
