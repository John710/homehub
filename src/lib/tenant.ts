import { and, eq, getTableColumns } from "drizzle-orm";
import { db } from "@/db";
import { integrationConnection, page, widget } from "@/db/schema";
import { containerServiceSchema } from "@/lib/container-service";
import type { WidgetData } from "@/lib/widgets";

/** Container jobs must never obtain credentials through another user's widget reference. */
export async function ownedContainerWidgets() {
  const rows = await db
    .select({ widget, ownerId: page.userId })
    .from(widget)
    .innerJoin(page, eq(widget.pageId, page.id))
    .where(eq(widget.type, "container"));
  return rows.map(({ widget: row, ownerId }) => ({ ...row, ownerId }));
}

/** Validate every connection reference before a widget config can reach a background job. */
export async function ownsConfigConnections(
  userId: string,
  config: Record<string, unknown>,
): Promise<boolean> {
  const ids = new Set<string>();
  if (typeof config.connectionId === "string" && config.connectionId) ids.add(config.connectionId);
  if (Array.isArray(config.connectionIds))
    for (const id of config.connectionIds) if (typeof id === "string" && id) ids.add(id);
  const service = containerServiceSchema.safeParse(config.service);
  if (service.success) ids.add(service.data.connectionId);
  for (const id of ids) {
    const [owned] = await db
      .select({ providerId: integrationConnection.providerId })
      .from(integrationConnection)
      .where(and(eq(integrationConnection.id, id), eq(integrationConnection.userId, userId)))
      .limit(1);
    if (!owned) return false;
    if (
      service.success &&
      id === service.data.connectionId &&
      owned.providerId !== service.data.provider
    ) {
      return false;
    }
  }
  return true;
}

export type PageRow = typeof page.$inferSelect;
export type WidgetRow = typeof widget.$inferSelect;

/** A page owned by the user, or undefined. */
export async function getOwnedPage(userId: string, pageId: string): Promise<PageRow | undefined> {
  const [row] = await db
    .select()
    .from(page)
    .where(and(eq(page.id, pageId), eq(page.userId, userId)))
    .limit(1);
  return row;
}

/** A widget whose page is owned by the user, or undefined. */
export async function getOwnedWidget(
  userId: string,
  widgetId: string,
): Promise<WidgetRow | undefined> {
  if (!widgetId) return undefined;
  const [row] = await db
    .select(getTableColumns(widget))
    .from(widget)
    .innerJoin(page, eq(widget.pageId, page.id))
    .where(and(eq(widget.id, widgetId), eq(page.userId, userId)))
    .limit(1);
  return row;
}

export function safeJson(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function toWidgetData(row: WidgetRow): WidgetData {
  // A type this build no longer knows (a removed widget) passes through as-is: the board draws
  // it as an empty, deletable card instead of silently turning it into some other widget.
  const type = row.type as WidgetData["type"];
  return {
    id: row.id,
    type,
    providerId: row.providerId,
    config: safeJson(row.configJson),
    layout: { x: row.layoutX, y: row.layoutY, w: row.layoutW, h: row.layoutH },
  };
}
