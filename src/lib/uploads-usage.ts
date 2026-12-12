/**
 * HomeHub — where an uploaded image is used.
 *
 * The settings page shows the uploaded icons and must not let one be deleted while a widget, a page
 * or a connection still points at it. The reference is the plain URL, so the check is a search for
 * it in the stored JSON, which covers every nested field without knowing each widget's shape.
 */

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { integrationConnection, page, widget } from "@/db/schema";

/** The file names of the uploads an arbitrary stored value points at. */
export function findUploadNames(text: string): string[] {
  const names: string[] = [];
  for (const match of text.matchAll(/\/api\/uploads\/([A-Za-z0-9-]+\.[a-z0-9]+)/g)) {
    if (!names.includes(match[1])) names.push(match[1]);
  }
  return names;
}

/** Upload name → the places that use it ("widget:link", "page:home", "connection:agent"). */
export async function uploadUsage(userId: string): Promise<Map<string, string[]>> {
  const usage = new Map<string, string[]>();
  const add = (text: string, where: string) => {
    for (const name of findUploadNames(text)) {
      const places = usage.get(name) ?? [];
      if (!places.includes(where)) places.push(where);
      usage.set(name, places);
    }
  };

  for (const row of await db
    .select({ type: widget.type, configJson: widget.configJson, userId: page.userId })
    .from(widget)
    .innerJoin(page, eq(widget.pageId, page.id))) {
    add(row.configJson, row.userId === userId ? `widget:${row.type}` : "shared");
  }
  for (const row of await db
    .select({
      providerId: integrationConnection.providerId,
      extraJson: integrationConnection.extraJson,
      userId: integrationConnection.userId,
    })
    .from(integrationConnection)) {
    add(row.extraJson, row.userId === userId ? `connection:${row.providerId}` : "shared");
  }
  for (const row of await db
    .select({ title: page.title, icon: page.icon, userId: page.userId })
    .from(page)) {
    if (row.icon) add(row.icon, row.userId === userId ? `page:${row.title}` : "shared");
  }

  return usage;
}
