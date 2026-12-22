/**
 * HomeHub — pure Immich shapes (the client lives in lib/immich-api.ts).
 *
 * The connection carries the API key in the `x-api-key` header (the pack preset), applied by
 * connection-http like every other connection. The widget lists albums/people for its editor,
 * resolves the chosen one's asset ids, and streams a preview thumbnail per shown photo
 * through our own route — the key never reaches the browser.
 */

export interface ImmichNamedItem {
  id: string;
  name: string;
}

function recordOf(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function strOf(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value) return value;
  }
  return "";
}

/** Pure: GET /api/albums answer (a bare array of AlbumResponseDto). */
export function normalizeImmichAlbums(raw: unknown): ImmichNamedItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ImmichNamedItem[] = [];
  for (const entry of raw) {
    const row = recordOf(entry);
    const id = strOf(row, "id");
    if (!id) continue;
    out.push({ id, name: strOf(row, "albumName", "name") || id });
  }
  return out;
}

/** Pure: GET /api/people answer ({people: [...]}, newest shapes tolerated). */
export function normalizeImmichPeople(raw: unknown): ImmichNamedItem[] {
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(recordOf(raw).people)
      ? (recordOf(raw).people as unknown[])
      : [];
  const out: ImmichNamedItem[] = [];
  for (const entry of list) {
    const row = recordOf(entry);
    const id = strOf(row, "id");
    if (!id) continue;
    out.push({ id, name: strOf(row, "name") || id });
  }
  return out;
}

/**
 * Pure: asset ids out of a search/metadata answer ({assets:{items:[...]}}), an album answer
 * ({assets:[...]}) or a bare array — whichever shape the endpoint generation returns.
 */
export function normalizeImmichAssetIds(raw: unknown): string[] {
  const candidates: unknown[] = [];
  const root = recordOf(raw);
  const assets = root.assets;
  if (Array.isArray(assets)) candidates.push(...assets);
  else if (assets !== null && typeof assets === "object") {
    const items = recordOf(assets).items;
    if (Array.isArray(items)) candidates.push(...items);
  }
  if (Array.isArray(raw)) candidates.push(...raw);
  if (Array.isArray(root.items)) candidates.push(...root.items);

  const out: string[] = [];
  const seen = new Set<string>();
  for (const entry of candidates) {
    const id = typeof entry === "string" ? entry : strOf(recordOf(entry), "id");
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export interface ImmichStatistics {
  users: number | null;
  photos: number | null;
  videos: number | null;
  storage: number | string | null;
}

function readCount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

/** Only totals are returned to the dashboard, never per-user statistics or identifiers. */
export function normalizeImmichStatistics(raw: unknown): ImmichStatistics {
  const row = recordOf(raw);
  const legacyStorage =
    typeof row.usage === "string" && /^\d+(?:[.,]\d+)?\s*(?:[KMGTPE]i?)?B$/i.test(row.usage.trim())
      ? row.usage.trim()
      : null;
  return {
    users: Array.isArray(row.usageByUser) ? row.usageByUser.length : null,
    photos: readCount(row.photos),
    videos: readCount(row.videos),
    storage: readCount(row.usage) ?? legacyStorage,
  };
}
