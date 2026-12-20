import { count, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { apiErrorBody } from "@/i18n/server-messages";
import { readOnlyIdentity } from "@/lib/api-read-identity";
import { APP_VERSION } from "@/lib/app-version";
export async function GET(request: Request) {
  const owner = await readOnlyIdentity(request);
  if (!owner) return Response.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });
  const [pages, widgets, connections] = await Promise.all([
    db.select({ count: count() }).from(schema.page).where(eq(schema.page.userId, owner)),
    db
      .select({ count: count() })
      .from(schema.widget)
      .innerJoin(schema.page, eq(schema.widget.pageId, schema.page.id))
      .where(eq(schema.page.userId, owner)),
    db
      .select({ count: count() })
      .from(schema.integrationConnection)
      .where(eq(schema.integrationConnection.userId, owner)),
  ]);
  return Response.json({
    version: APP_VERSION,
    pages: { count: pages[0]?.count ?? 0 },
    widgets: { count: widgets[0]?.count ?? 0 },
    connections: { count: connections[0]?.count ?? 0 },
  });
}
