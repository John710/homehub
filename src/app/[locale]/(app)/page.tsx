import { asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { GridBoard } from "@/components/grid/grid-board";
import { db } from "@/db";
import { integrationConnection, widget } from "@/db/schema";
import { auth } from "@/lib/auth";
import { ensureStartPage } from "@/lib/page-service";
import { toWidgetData } from "@/lib/tenant";

/** Стартовая страница: есть всегда, открывается по умолчанию на "/". */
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
  const connections = await db
    .select({
      id: integrationConnection.id,
      providerId: integrationConnection.providerId,
      baseUrl: integrationConnection.baseUrl,
    })
    .from(integrationConnection)
    .where(eq(integrationConnection.userId, session.user.id));

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="mb-4 font-semibold font-serif text-xl">{start.title}</h1>
      <GridBoard
        pageId={start.id}
        initialWidgets={widgets.map(toWidgetData)}
        connections={connections}
      />
    </div>
  );
}
