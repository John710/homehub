/**
 * HomeHub — server-side Immich requests through a connection (the photo widget's source).
 */

import type { integrationConnection } from "@/db/schema";
import { connectionJson, connectionRaw } from "@/lib/connection-http";
import { HttpError } from "@/lib/http";
import {
  type ImmichNamedItem,
  type ImmichStatistics,
  normalizeImmichAlbums,
  normalizeImmichAssetIds,
  normalizeImmichPeople,
  normalizeImmichStatistics,
} from "@/lib/immich";

type ConnectionRow = typeof integrationConnection.$inferSelect;

/** Every album of the connected Immich user. */
export async function fetchImmichAlbums(conn: ConnectionRow): Promise<ImmichNamedItem[]> {
  const raw = await connectionJson<unknown>(conn, "/api/albums", "GET", 2 * 1024 * 1024);
  return normalizeImmichAlbums(raw);
}

/** The recognized people (first page of 200 — plenty for a picker). */
export async function fetchImmichPeople(conn: ConnectionRow): Promise<ImmichNamedItem[]> {
  const raw = await connectionJson<unknown>(conn, "/api/people?size=200", "GET", 1024 * 1024);
  return normalizeImmichPeople(raw);
}

/**
 * Asset ids of one album or one person, via metadata search first and the plainer
 * endpoints as fallbacks (the search shapes moved between Immich generations).
 */
export async function fetchImmichAssetIds(
  conn: ConnectionRow,
  source: { albumId?: string; personId?: string },
): Promise<string[]> {
  const body = source.albumId
    ? { albumIds: [source.albumId] }
    : { personIds: [source.personId], type: "IMAGE" };
  try {
    const ids = new Set<string>();
    let page = 1;
    // Bound a refresh to 10,000 photos and 40 pages; never silently stop at page one.
    for (let count = 0; count < 40; count++) {
      const raw = await connectionJson<{ assets?: { nextPage?: string | number | null } }>(
        conn,
        "/api/search/metadata",
        "POST",
        2 * 1024 * 1024,
        JSON.stringify({ ...body, type: "IMAGE", page, size: 250 }),
      );
      for (const id of normalizeImmichAssetIds(raw)) ids.add(id);
      const next = Number(raw?.assets?.nextPage);
      if (!Number.isInteger(next) || next <= page) break;
      page = next;
    }
    if (ids.size > 0) return [...ids];
  } catch {
    // Fall through to the plainer endpoints below.
  }

  if (source.albumId) {
    const raw = await connectionJson<unknown>(
      conn,
      `/api/albums/${encodeURIComponent(source.albumId)}`,
      "GET",
      4 * 1024 * 1024,
    );
    return normalizeImmichAssetIds(raw);
  }
  if (source.personId) {
    const raw = await connectionJson<unknown>(
      conn,
      `/api/search/person?personId=${encodeURIComponent(source.personId)}`,
      "GET",
      2 * 1024 * 1024,
    );
    return normalizeImmichAssetIds(raw);
  }
  return [];
}

export interface ImmichThumbnail {
  body: Buffer;
  contentType: string;
}

/** One asset's preview thumbnail (the widget's rotating frame), bytes only. */
export async function fetchImmichThumbnail(
  conn: ConnectionRow,
  assetId: string,
): Promise<ImmichThumbnail> {
  const res = await connectionRaw(
    conn,
    `/api/assets/${encodeURIComponent(assetId)}/thumbnail?size=preview`,
    "GET",
    8 * 1024 * 1024,
  );
  if (res.status >= 400) {
    throw new Error(`Immich thumbnail HTTP ${res.status}`);
  }
  return {
    body: res.body,
    contentType: res.headers.get("content-type") ?? "image/jpeg",
  };
}

export async function fetchImmichStatistics(conn: ConnectionRow): Promise<ImmichStatistics> {
  const current = await connectionJson(conn, "/api/server/statistics").catch((error: unknown) => {
    if (!(error instanceof HttpError) || error.status !== 404) throw error;
    return connectionJson(conn, "/api/server-info/statistics");
  });
  return normalizeImmichStatistics(current);
}
