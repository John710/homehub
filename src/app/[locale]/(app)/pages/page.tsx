import { asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PagesManager } from "@/components/pages/pages-manager";
import { db } from "@/db";
import { page } from "@/db/schema";
import { auth } from "@/lib/auth";
import { ensureStartPage } from "@/lib/page-service";
import { START_SLUG } from "@/lib/pages";

export default async function PagesListPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  const t = await getTranslations();
  await ensureStartPage(session.user.id, t("pages.start"));

  const rows = await db
    .select({ id: page.id, title: page.title, slug: page.slug, icon: page.icon })
    .from(page)
    .where(eq(page.userId, session.user.id))
    .orderBy(asc(page.position), asc(page.createdAt));

  const pages = rows.map((row) => ({ ...row, isStart: row.slug === START_SLUG }));

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6">
        <h1 className="font-semibold font-serif text-2xl">{t("pages.title")}</h1>
        <p className="mt-1 text-base-content/60 text-sm">{t("pages.subtitle")}</p>
      </div>
      <PagesManager initialPages={pages} />
    </div>
  );
}
