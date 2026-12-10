import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { imageUpdate, integrationConnection, widget } from "@/db/schema";
import { imageRepoDigests, inspectContainer } from "@/lib/docker-api";
import { checkUpdate, type UpdateCheck } from "@/lib/registry";
import { safeJson } from "@/lib/tenant";

type ConnectionRow = typeof integrationConnection.$inferSelect;

/** Интервал автопроверки по умолчанию, минуты (6 часов). */
export const DEFAULT_UPDATE_INTERVAL_MIN = 360;

/** Интервал автопроверки подключения в минутах; 0 — только по требованию. */
export function updateIntervalMin(conn: ConnectionRow): number {
  const extra = safeJson(conn.extraJson);
  const value = extra.updateInterval;
  if (typeof value === "number" && value >= 0) return value;
  return DEFAULT_UPDATE_INTERVAL_MIN;
}

/** Проверяет образ контейнера и сохраняет результат в БД. */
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
  const existing = db
    .select({ id: imageUpdate.id })
    .from(imageUpdate)
    .where(and(eq(imageUpdate.connectionId, conn.id), eq(imageUpdate.containerId, containerId)))
    .get();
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
    db.update(imageUpdate).set(values).where(eq(imageUpdate.id, existing.id)).run();
  } else {
    db.insert(imageUpdate)
      .values({ id: randomUUID(), ...values })
      .run();
  }
  return result;
}

export interface StoredUpdate {
  containerId: string;
  image: string;
  updateAvailable: boolean;
  checkedAt: number;
}

/** Сохранённые результаты по списку контейнеров подключения. */
export function loadUpdates(connectionId: string, containerIds: string[]): StoredUpdate[] {
  if (containerIds.length === 0) return [];
  const wanted = new Set(containerIds);
  return db
    .select()
    .from(imageUpdate)
    .where(eq(imageUpdate.connectionId, connectionId))
    .all()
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
 * Фоново проверяет образы контейнеров по интервалу каждого Docker-подключения.
 * Проверяются только контейнеры, на которые ссылаются виджеты «Контейнер».
 */
export async function runImageChecks(): Promise<void> {
  const connections = db
    .select()
    .from(integrationConnection)
    .where(eq(integrationConnection.providerId, "docker"))
    .all();
  if (connections.length === 0) return;

  const widgets = db.select().from(widget).where(eq(widget.type, "container")).all();

  for (const conn of connections) {
    const interval = updateIntervalMin(conn);
    if (interval <= 0) continue;

    const targets = new Set<string>();
    for (const w of widgets) {
      const config = safeJson(w.configJson);
      if (config.connectionId !== conn.id) continue;
      for (const id of itemIds(config)) targets.add(id);
    }

    const existing = db
      .select()
      .from(imageUpdate)
      .where(eq(imageUpdate.connectionId, conn.id))
      .all();
    const lastChecked = new Map(existing.map((row) => [row.containerId, row.checkedAt.getTime()]));

    for (const id of targets) {
      const last = lastChecked.get(id);
      if (last !== undefined && Date.now() - last < interval * 60_000) continue;
      try {
        await checkContainerUpdate(conn, id);
      } catch {
        // один сбойный контейнер не должен ронять остальные
      }
    }
  }
}
