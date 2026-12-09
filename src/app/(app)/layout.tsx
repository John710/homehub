import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { SiteHeader } from "@/components/layout/site-header";
import { VersionLine } from "@/components/layout/version-line";
import { getT } from "@/i18n/server";
import { auth } from "@/lib/auth";

/**
 * Защищённая группа маршрутов. Proxy уже отсеивает запросы без cookie сессии,
 * но здесь — полная проверка сессии по БД (источник истины).
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");

  const t = await getT();

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader name={session.user.name} />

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
