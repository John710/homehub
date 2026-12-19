import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ProfileForm } from "@/components/profile/profile-form";
import { db } from "@/db";
import { user as userTable } from "@/db/schema";
import { auth } from "@/lib/auth";
import { oidcEnabled, oidcProviderName } from "@/lib/env";
import { linkedAccountInfo } from "@/lib/oidc-profile";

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
    <div className="mx-auto flex max-w-3xl flex-col gap-8">
      <div>
        <h1 className="font-semibold font-serif text-2xl">{t("profile.title")}</h1>
        <p className="mt-1 text-base-content/60 text-sm">{t("profile.subtitle")}</p>
      </div>

      <ProfileForm
        name={session.user.name}
        email={session.user.email}
        roleLabel={t(roleKey)}
        image={session.user.image}
        hasPassword={hasPassword}
        oidcProviderName={oidcEnabled ? oidcProviderName : undefined}
        oidcLinkedAccountId={oidcLinkedAccountId}
        twoFactorEnabled={dbUser?.twoFactorEnabled ?? false}
      />
    </div>
  );
}
