import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { auth } from "@/lib/auth";
import { t } from "@/lib/i18n";

/**
 * Защищённая группа маршрутов. Proxy уже отсеивает запросы без cookie сессии,
 * но здесь — полная проверка сессии по БД (источник истины).
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");

  const admin = session.user.role === "admin";

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between gap-4 border-b border-black/10 px-6 py-3 dark:border-white/15">
        <div className="flex items-center gap-4">
          <Link href="/" className="font-semibold">
            {t("app.name")}
          </Link>
          <nav className="flex items-center gap-3 text-sm">
            <Link href="/" className="opacity-70 hover:opacity-100">
              {t("nav.dashboard")}
            </Link>
            <Link href="/connections" className="opacity-70 hover:opacity-100">
              {t("nav.connections")}
            </Link>
            {admin && (
              <>
                <Link href="/admin/invites" className="opacity-70 hover:opacity-100">
                  {t("nav.invites")}
                </Link>
                <Link href="/admin/settings" className="opacity-70 hover:opacity-100">
                  {t("nav.settings")}
                </Link>
              </>
            )}
          </nav>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span className="opacity-60">{session.user.name}</span>
          <SignOutButton />
        </div>
      </header>
      <main className="flex-1 p-6">{children}</main>
    </div>
  );
}
