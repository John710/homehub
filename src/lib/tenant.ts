import { and, eq, getTableColumns } from "drizzle-orm";
import { db } from "@/db";
import { page, widget } from "@/db/schema";
import type { WidgetData } from "@/lib/widgets";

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
