import { randomUUID } from "node:crypto";
import { and, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { imageUpdate, integrationConnection, widget } from "@/db/schema";
import { imageRepoDigests, inspectContainer } from "@/lib/docker-api";
import { AGENT_PROVIDER_ID } from "@/lib/infra";
import { checkUpdate, type UpdateCheck } from "@/lib/registry";
import { safeJson } from "@/lib/tenant";

type ConnectionRow = typeof integrationConnection.$inferSelect;

/** Default auto-check interval, minutes (6 hours). */
export const DEFAULT_UPDATE_INTERVAL_MIN = 360;

/** Connection auto-check interval in minutes; 0 — on demand only. */
export function updateIntervalMin(conn: ConnectionRow): number {
  const extra = safeJson(conn.extraJson);
  const value = extra.updateInterval;
  if (typeof value === "number" && value >= 0) return value;
  return DEFAULT_UPDATE_INTERVAL_MIN;
}

/** Checks a container image and stores the result in the DB. */
export async function checkContainerUpdate(
  conn: ConnectionRow,
  containerId: string,
): Promise<UpdateCheck | null> {
  const inspect = await inspectContainer(conn, containerId);
  const image = inspect?.Config?.Image ?? "";
  if (!image) return null;

  let repoDigests: string[] = [];
  try {
    repoDigests = await imageRepoDigests(conn, image);
  } catch {
    repoDigests = [];
  }
  const result = await checkUpdate(image, repoDigests);

  const now = new Date();
  const [existing] = await db
    .select({ id: imageUpdate.id })
    .from(imageUpdate)
    .where(and(eq(imageUpdate.connectionId, conn.id), eq(imageUpdate.containerId, containerId)))
    .limit(1);
  const values = {
    connectionId: conn.id,
    containerId,
    image,
    updateAvailable: result.updateAvailable,
    localDigest: result.current,
    remoteDigest: result.latest,
    checkedAt: now,
  };
  if (existing) {
    await db.update(imageUpdate).set(values).where(eq(imageUpdate.id, existing.id));
  } else {
    await db.insert(imageUpdate).values({ id: randomUUID(), ...values });
  }
  return result;
}

export interface StoredUpdate {
  containerId: string;
  image: string;
  updateAvailable: boolean;
  checkedAt: number;
}

/** Stored results for a connection's container list. */
export async function loadUpdates(
  connectionId: string,
  containerIds: string[],
): Promise<StoredUpdate[]> {
  if (containerIds.length === 0) return [];
  const wanted = new Set(containerIds);
  const rows = await db
    .select()
    .from(imageUpdate)
    .where(eq(imageUpdate.connectionId, connectionId));
  return rows
    .filter((row) => wanted.has(row.containerId))
    .map((row) => ({
      containerId: row.containerId,
      image: row.image,
      updateAvailable: row.updateAvailable,
      checkedAt: row.checkedAt.getTime(),
    }));
}

function itemIds(config: Record<string, unknown>): string[] {
  const items = Array.isArray(config.items) ? config.items : [];
  return items
    .map((it) => (it && typeof it === "object" ? (it as { id?: unknown }).id : undefined))
    .filter((id): id is string => typeof id === "string" && id.length > 0);
}

/**
 * Background-checks container images at each Docker connection's interval.
 * Only containers referenced by "Container" widgets are checked.
 */
export async function runImageChecks(): Promise<void> {
  const connections = await db
    .select()
    .from(integrationConnection)
    .where(
      or(
        eq(integrationConnection.providerId, "docker"),
        eq(integrationConnection.providerId, AGENT_PROVIDER_ID),
      ),
    );
  if (connections.length === 0) return;

  const widgets = await db.select().from(widget).where(eq(widget.type, "container"));

  for (const conn of connections) {
    const interval = updateIntervalMin(conn);
    if (interval <= 0) continue;

    const targets = new Set<string>();
    for (const w of widgets) {
      const config = safeJson(w.configJson);
      if (config.connectionId !== conn.id) continue;
      for (const id of itemIds(config)) targets.add(id);
    }

    const existing = await db
      .select()
      .from(imageUpdate)
      .where(eq(imageUpdate.connectionId, conn.id));
    const lastChecked = new Map(existing.map((row) => [row.containerId, row.checkedAt.getTime()]));

    for (const id of targets) {
      const last = lastChecked.get(id);
      if (last !== undefined && Date.now() - last < interval * 60_000) continue;
      try {
        await checkContainerUpdate(conn, id);
      } catch {
        // one failing container must not bring down the rest
      }
    }
  }
}
