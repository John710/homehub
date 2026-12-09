import { desc } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { InvitesManager } from "@/components/admin/invites-manager";
import { db } from "@/db";
import { invite } from "@/db/schema";
import { auth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { toInviteSummary } from "@/lib/invites";

export default async function InvitesPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  if (session.user.role !== "admin") redirect("/");

  const rows = await db.select().from(invite).orderBy(desc(invite.createdAt));

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6">
        <h1 className="font-semibold font-serif text-2xl">{t("invites.title")}</h1>
        <p className="mt-1 text-base-content/60 text-sm">{t("invites.subtitle")}</p>
      </div>
      <InvitesManager initialInvites={rows.map(toInviteSummary)} />
    </div>
  );
}
