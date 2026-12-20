import { asc, desc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { InvitesManager } from "@/components/admin/invites-manager";
import { ConnectionsManager } from "@/components/connections/connections-manager";
import { PagesManager } from "@/components/pages/pages-manager";
import { NotificationPrefsSection } from "@/components/profile/notification-prefs-section";
import { DeliverySettings } from "@/components/settings/delivery-settings";
import { IconsManager } from "@/components/settings/icons-manager";
import { SettingsFrame } from "@/components/settings/settings-frame";
import { db } from "@/db";
import { integrationConnection, invite } from "@/db/schema";
import { redirect } from "@/i18n/navigation";
import { auth } from "@/lib/auth";
import type { AuthType, ConnectionSummary } from "@/lib/connections";
import { toInviteSummary } from "@/lib/invites";
import { ensureStartPage, listPages } from "@/lib/page-service";
import { safeJson } from "@/lib/tenant";
import { listUploads } from "@/lib/uploads";
import { uploadUsage } from "@/lib/uploads-usage";

/** Settings: pages, connections and (for an administrator) panel access. */
export default async function SettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return redirect({ href: "/sign-in?next=%2Fsettings", locale });

  const t = await getTranslations();
  const admin = session.user.role === "admin";

  await ensureStartPage(session.user.id, t("pages.start"));

  const pages = await listPages(session.user.id);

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

  const usage = await uploadUsage(session.user.id);
  const icons = listUploads().map((file) => ({
    ...file,
    usedBy: usage.get(file.name) ?? [],
  }));

  return (
    <SettingsFrame
      delivery={
        <>
          <DeliverySettings />
          <NotificationPrefsSection />
        </>
      }
    >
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
    </SettingsFrame>
  );
}
