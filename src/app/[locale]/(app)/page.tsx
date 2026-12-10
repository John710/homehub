import { asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { GridBoard } from "@/components/grid/grid-board";
import { db } from "@/db";
import { integrationConnection, widget } from "@/db/schema";
import { auth } from "@/lib/auth";
import { ensureStartPage } from "@/lib/page-service";
import { safeJson, toWidgetData } from "@/lib/tenant";

/** Start page: always exists, opens by default at "/". */
export default async function StartPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  const t = await getTranslations();
  const start = await ensureStartPage(session.user.id, t("pages.start"));

  const widgets = await db
    .select()
    .from(widget)
    .where(eq(widget.pageId, start.id))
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
        pageId={start.id}
        initialWidgets={widgets.map(toWidgetData)}
        connections={connections}
      />
    </div>
  );
}
