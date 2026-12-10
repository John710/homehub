import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { SiteHeader } from "@/components/layout/site-header";
import { VersionLine } from "@/components/layout/version-line";
import { redirect } from "@/i18n/navigation";
import { listPages } from "@/lib/page-service";
import { getCurrentUser } from "@/lib/session";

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
  const pages = await listPages(user.id);

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader name={user.name} image={user.image} pages={pages} />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>

      <footer className="border-base-300 border-t px-4 py-6 text-base-content/60 text-xs">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-center gap-x-4 gap-y-1 text-center sm:justify-between sm:text-left">
          <p>{t("footer.note")}</p>
          <VersionLine />
        </div>
      </footer>
    </div>
  );
}
