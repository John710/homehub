import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { AppHeader } from "@/components/layout/app-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { localeNames } from "@/i18n/locale-names";
import { redirect } from "@/i18n/navigation";
import { listPages } from "@/lib/page-service";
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
    redirect({ href: "/sign-in", locale });
    return null;
  }

  const t = await getTranslations();
  const labels = shellLabels(await getTranslations("shell"));
  const pages = await listPages(user.id);

  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader name={user.name} image={user.image} pages={pages} names={await localeNames()} />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>

      <SiteFooter name={t("app.name")} labels={labels} />
    </div>
  );
}
