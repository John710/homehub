import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { apiErrorBody } from "@/i18n/server-messages";
import { readOnlyIdentity } from "@/lib/api-read-identity";
export async function GET(request: Request) {
  const owner = await readOnlyIdentity(request);
  if (!owner) return Response.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });
  const pages = await db
    .select({
      id: schema.page.id,
      name: schema.page.title,
      slug: schema.page.slug,
      order: schema.page.position,
    })
    .from(schema.page)
    .where(eq(schema.page.userId, owner))
    .orderBy(asc(schema.page.position), asc(schema.page.id));
  return Response.json({ pages });
}
