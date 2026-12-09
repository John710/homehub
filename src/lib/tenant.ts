import { and, eq, getTableColumns } from "drizzle-orm";
import { db } from "@/db";
import { page, widget } from "@/db/schema";
import { isWidgetType, type WidgetData } from "@/lib/widgets";

export type PageRow = typeof page.$inferSelect;
export type WidgetRow = typeof widget.$inferSelect;

/** Страница, принадлежащая пользователю, или undefined. */
export async function getOwnedPage(userId: string, pageId: string): Promise<PageRow | undefined> {
  return db
    .select()
    .from(page)
    .where(and(eq(page.id, pageId), eq(page.userId, userId)))
    .get();
}

/** Виджет, чья страница принадлежит пользователю, или undefined. */
export async function getOwnedWidget(
  userId: string,
  widgetId: string,
): Promise<WidgetRow | undefined> {
  if (!widgetId) return undefined;
  return db
    .select(getTableColumns(widget))
    .from(widget)
    .innerJoin(page, eq(widget.pageId, page.id))
    .where(and(eq(widget.id, widgetId), eq(page.userId, userId)))
    .get();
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
  const type = isWidgetType(row.type) ? row.type : "note";
  return {
    id: row.id,
    type,
    providerId: row.providerId,
    config: safeJson(row.configJson),
    layout: { x: row.layoutX, y: row.layoutY, w: row.layoutW, h: row.layoutH },
  };
}
