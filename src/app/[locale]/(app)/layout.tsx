import { headers } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { AppHeader } from "@/components/layout/app-header";
import { MobileNav } from "@/components/layout/mobile-nav";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteFrame } from "@/components/layout/site-frame";
import { localeNames } from "@/i18n/locale-names";
import { redirect } from "@/i18n/navigation";
import { listPages } from "@/lib/page-service";
import { safeNextPath } from "@/lib/safe-next";
import { getCurrentUser } from "@/lib/session";
import { shellLabels } from "@/lib/shell-types";

/**
 * Protected route group. The proxy only deals with the language; the session check happens
 * here, against the DB (the source of truth).
 */
export default async function AppLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await getCurrentUser();
  if (!user) {
    const next = safeNextPath((await headers()).get("x-homehub-return-path"));
    redirect({ href: `/sign-in?next=${encodeURIComponent(next)}`, locale });
    return null;
  }

  const t = await getTranslations();
  const labels = shellLabels(await getTranslations("shell"));
  const pages = await listPages(user.id);

  return (
    <SiteFrame
      header={
        <AppHeader name={user.name} image={user.image} pages={pages} names={await localeNames()} />
      }
      footer={<SiteFooter name={t("app.name")} labels={labels} />}
      skipLabel={t("suiteAuth.skipToContent")}
    >
      {children}
      <MobileNav key={user.id} userId={user.id} pages={pages} />
    </SiteFrame>
  );
}
