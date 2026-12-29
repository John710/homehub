import { asc, desc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { InvitesManager } from "@/components/admin/invites-manager";
import { ConnectionsManager } from "@/components/connections/connections-manager";
import { PagesManager } from "@/components/pages/pages-manager";
import { IconsManager } from "@/components/settings/icons-manager";
import { SettingsSubpage } from "@/components/settings/settings-subpage";
import { db } from "@/db";
import { integrationConnection, invite } from "@/db/schema";
import { redirect } from "@/i18n/navigation";
import { localizedPath } from "@/i18n/paths";
import { auth } from "@/lib/auth";
import type { AuthType, ConnectionSummary } from "@/lib/connections";
import { toInviteSummary } from "@/lib/invites";
import { ensureStartPage, listPages } from "@/lib/page-service";
import { safeJson } from "@/lib/tenant";
import { listUploads } from "@/lib/uploads";
import { uploadUsage } from "@/lib/uploads-usage";

export default async function SettingsArea({
  params,
}: {
  params: Promise<{ locale: "ru" | "en"; area: string }>;
}) {
  const { locale, area } = await params;
  if (area !== "pages" && area !== "connections" && area !== "access") notFound();
  setRequestLocale(locale);
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session)
    return redirect({ href: `/sign-in?next=${encodeURIComponent(`/settings/${area}`)}`, locale });
  const t = await getTranslations();
  const back = {
    backLabel: t("suiteProfile.settingsTitle"),
    backHref: localizedPath(locale, "/settings"),
  };

  if (area === "pages") {
    await ensureStartPage(session.user.id, t("pages.start"));
    const [pages, usage] = await Promise.all([
      listPages(session.user.id),
      uploadUsage(session.user.id),
    ]);
    const icons = listUploads().map((file) => ({ ...file, usedBy: usage.get(file.name) ?? [] }));
    return (
      <SettingsSubpage title={t("pages.title")} {...back}>
        <PagesManager initialPages={pages} />
        <section className="flex flex-col gap-3">
          <h2 className="font-semibold font-serif text-lg">{t("settings.icons.title")}</h2>
          <IconsManager initialFiles={icons} />
        </section>
      </SettingsSubpage>
    );
  }

  if (area === "connections") {
    const rows = await db
      .select()
      .from(integrationConnection)
      .where(eq(integrationConnection.userId, session.user.id))
      .orderBy(asc(integrationConnection.providerKind), asc(integrationConnection.providerId));
    const connections: ConnectionSummary[] = rows.map((row) => ({
      id: row.id,
      providerKind: row.providerKind,
      providerId: row.providerId,
      baseUrl: row.baseUrl,
      authType: row.authType as AuthType,
      extra: safeJson(row.extraJson),
      hasSecret: Boolean(row.secretBlob),
    }));
    return (
      <SettingsSubpage title={t("connections.title")} {...back}>
        <ConnectionsManager initialConnections={connections} />
      </SettingsSubpage>
    );
  }

  if (session.user.role !== "admin") notFound();
  const invites = await db.select().from(invite).orderBy(desc(invite.createdAt));
  return (
    <SettingsSubpage title={t("invites.title")} {...back}>
      <InvitesManager initialInvites={invites.map(toInviteSummary)} />
    </SettingsSubpage>
  );
}
