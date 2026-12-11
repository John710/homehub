import { and, asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { GridBoard } from "@/components/grid/grid-board";
import { db } from "@/db";
import { integrationConnection, page, widget } from "@/db/schema";
import { auth } from "@/lib/auth";
import { safeJson, toWidgetData } from "@/lib/tenant";

export default async function PageView({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  const [row] = await db
    .select()
    .from(page)
    .where(and(eq(page.userId, session.user.id), eq(page.slug, slug)))
    .limit(1);
  if (!row) notFound();

  const widgets = await db
    .select()
    .from(widget)
    .where(eq(widget.pageId, row.id))
    .orderBy(asc(widget.layoutY), asc(widget.layoutX));
  const connRows = await db
    .select({
      id: integrationConnection.id,
      providerId: integrationConnection.providerId,
      baseUrl: integrationConnection.baseUrl,
      extraJson: integrationConnection.extraJson,
    })
    .from(integrationConnection)
    .where(eq(integrationConnection.userId, session.user.id));
  const connections = connRows.map((row) => {
    const extra = safeJson(row.extraJson);
    return {
      id: row.id,
      providerId: row.providerId,
      baseUrl: row.baseUrl,
      name: typeof extra.name === "string" ? extra.name : undefined,
      icon: typeof extra.icon === "string" ? extra.icon : undefined,
      hostType: typeof extra.hostType === "string" ? extra.hostType : undefined,
    };
  });

  return (
    <div className="mx-auto max-w-6xl">
      <GridBoard
        pageId={row.id}
        initialWidgets={widgets.map(toWidgetData)}
        connections={connections}
      />
    </div>
  );
}
