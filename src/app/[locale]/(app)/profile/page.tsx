import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ProfileForm } from "@/components/profile/profile-form";
import { db } from "@/db";
import { user as userTable } from "@/db/schema";
import { auth } from "@/lib/auth";
import { oidcEnabled, oidcProviderName } from "@/lib/env";
import { linkedAccountInfo } from "@/lib/oidc";

export default async function ProfilePage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  const t = await getTranslations();
  const roleKey = session.user.role === "admin" ? "profile.roleAdmin" : "profile.roleUser";

  // Linked sign-in methods decide what the profile can offer: a provider-only
  // account has no password to change, and unlinking must keep a way in.
  const accountsResult = await auth.api.listUserAccounts({ headers: await headers() });
  const accounts = Array.isArray(accountsResult) ? accountsResult : [];
  const { hasPassword, oidcLinkedAccountId } = linkedAccountInfo(accounts);

  const [dbUser] = await db
    .select({ twoFactorEnabled: userTable.twoFactorEnabled })
    .from(userTable)
    .where(eq(userTable.id, session.user.id))
    .limit(1);

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6">
        <h1 className="font-semibold font-serif text-2xl">{t("profile.title")}</h1>
        <p className="mt-1 text-base-content/60 text-sm">{t("profile.subtitle")}</p>
      </div>

      <div className="card border border-base-300 bg-base-100">
        <div className="card-body gap-5">
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-base-content/60">{t("profile.email")}</span>
            <span>{session.user.email}</span>
          </div>
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-base-content/60">{t("profile.role")}</span>
            <span>{t(roleKey)}</span>
          </div>
          <ProfileForm
            name={session.user.name}
            image={session.user.image}
            hasPassword={hasPassword}
            oidcProviderName={oidcEnabled ? oidcProviderName : undefined}
            oidcLinkedAccountId={oidcLinkedAccountId}
            twoFactorEnabled={dbUser?.twoFactorEnabled ?? false}
          />
        </div>
      </div>
    </div>
  );
}
