import { desc } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { InvitesManager } from "@/components/admin/invites-manager";
import { SettingsForm } from "@/components/admin/settings-form";
import { db } from "@/db";
import { invite } from "@/db/schema";
import { auth } from "@/lib/auth";
import { getRegistrationMode } from "@/lib/config";
import { toInviteSummary } from "@/lib/invites";

export default async function SettingsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  const t = await getTranslations();
  const admin = session.user.role === "admin";

  const invites = admin ? await db.select().from(invite).orderBy(desc(invite.createdAt)) : [];
  const mode = admin ? await getRegistrationMode() : null;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8">
      <div>
        <h1 className="font-semibold font-serif text-2xl">{t("settings.title")}</h1>
        <p className="mt-1 text-base-content/60 text-sm">{t("settings.subtitle")}</p>
      </div>

      {admin ? (
        <>
          <section className="flex flex-col gap-3">
            <h2 className="font-serif text-lg font-semibold">{t("settings.registration")}</h2>
            <SettingsForm initialMode={mode ?? "invite"} />
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="font-serif text-lg font-semibold">{t("invites.title")}</h2>
            <InvitesManager initialInvites={invites.map(toInviteSummary)} />
          </section>
        </>
      ) : (
        <p className="text-base-content/60 text-sm">{t("settings.adminOnly")}</p>
      )}
    </div>
  );
}
