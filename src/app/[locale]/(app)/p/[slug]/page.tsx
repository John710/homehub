import { and, asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { GridBoard } from "@/components/grid/grid-board";
import { db } from "@/db";
import { integrationConnection, page, widget } from "@/db/schema";
import { Link } from "@/i18n/navigation";
import { auth } from "@/lib/auth";
import { toWidgetData } from "@/lib/tenant";

export default async function PageView({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  const t = await getTranslations();

  const row = await db
    .select()
    .from(page)
    .where(and(eq(page.userId, session.user.id), eq(page.slug, slug)))
    .get();
  if (!row) notFound();

  const widgets = await db
    .select()
    .from(widget)
    .where(eq(widget.pageId, row.id))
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
      <div className="mb-4 flex items-center gap-3">
        <Link href="/" className="link text-sm">
          ← {t("pages.title")}
        </Link>
        <h1 className="font-semibold font-serif text-xl">{row.title}</h1>
      </div>
      <GridBoard
        pageId={row.id}
        initialWidgets={widgets.map(toWidgetData)}
        connections={connections}
      />
    </div>
  );
}
