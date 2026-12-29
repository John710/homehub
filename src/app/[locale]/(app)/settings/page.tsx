import { headers } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SettingsFrame } from "@/components/settings/settings-frame";
import { Link, redirect } from "@/i18n/navigation";
import { auth } from "@/lib/auth";

export default async function SettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return redirect({ href: "/sign-in?next=%2Fsettings", locale });
  const t = await getTranslations();
  return (
    <SettingsFrame>
      <nav className="flex flex-wrap gap-2" aria-label={t("suiteProfile.settingsTitle")}>
        <Link className="btn btn-outline" href="/settings/pages">
          {t("pages.title")}
        </Link>
        <Link className="btn btn-outline" href="/settings/connections">
          {t("connections.title")}
        </Link>
        {session.user.role === "admin" && (
          <Link className="btn btn-outline" href="/settings/access">
            {t("invites.title")}
          </Link>
        )}
      </nav>
    </SettingsFrame>
  );
}
