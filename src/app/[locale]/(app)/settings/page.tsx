import { asc, desc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { InvitesManager } from "@/components/admin/invites-manager";
import { ConnectionsManager } from "@/components/connections/connections-manager";
import { PagesManager } from "@/components/pages/pages-manager";
import { IconsManager } from "@/components/settings/icons-manager";
import { db } from "@/db";
import { integrationConnection, invite, page } from "@/db/schema";
import { auth } from "@/lib/auth";
import type { AuthType, ConnectionSummary } from "@/lib/connections";
import { toInviteSummary } from "@/lib/invites";
import { ensureStartPage } from "@/lib/page-service";
import { START_SLUG } from "@/lib/pages";
import { safeJson } from "@/lib/tenant";
import { listUploads } from "@/lib/uploads";
import { uploadUsage } from "@/lib/uploads-usage";

/** Settings: pages, connections and (for an administrator) panel access. */
export default async function SettingsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  const t = await getTranslations();
  const admin = session.user.role === "admin";

  await ensureStartPage(session.user.id, t("pages.start"));

  const pageRows = await db
    .select({ id: page.id, title: page.title, slug: page.slug, icon: page.icon })
    .from(page)
    .where(eq(page.userId, session.user.id))
    .orderBy(asc(page.position), asc(page.createdAt));
  const pages = pageRows.map((row) => ({ ...row, isStart: row.slug === START_SLUG }));

  const connRows = await db
    .select()
    .from(integrationConnection)
    .where(eq(integrationConnection.userId, session.user.id))
    .orderBy(asc(integrationConnection.providerKind), asc(integrationConnection.providerId));
  const connections: ConnectionSummary[] = connRows.map((row) => ({
    id: row.id,
    providerKind: row.providerKind,
    providerId: row.providerId,
    baseUrl: row.baseUrl,
    authType: row.authType as AuthType,
    extra: safeJson(row.extraJson),
    hasSecret: Boolean(row.secretBlob),
  }));

  const invites = admin ? await db.select().from(invite).orderBy(desc(invite.createdAt)) : [];

  const usage = uploadUsage();
  const icons = listUploads().map((file) => ({
    ...file,
    usedBy: usage.get(file.name) ?? [],
  }));

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-10">
      <div>
        <h1 className="font-semibold font-serif text-2xl">{t("settings.title")}</h1>
        <p className="mt-1 text-base-content/60 text-sm">{t("settings.subtitle")}</p>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold font-serif text-lg">{t("pages.title")}</h2>
        <PagesManager initialPages={pages} />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold font-serif text-lg">{t("connections.title")}</h2>
        <ConnectionsManager initialConnections={connections} />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold font-serif text-lg">{t("settings.icons.title")}</h2>
        <IconsManager initialFiles={icons} />
      </section>

      {admin && (
        <section className="flex flex-col gap-3">
          <h2 className="font-semibold font-serif text-lg">{t("invites.title")}</h2>
          <InvitesManager initialInvites={invites.map(toInviteSummary)} />
        </section>
      )}
    </div>
  );
}
