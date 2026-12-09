import { LayoutGrid } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { ThemeToggle } from "@/components/theme-toggle";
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
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-base-300 border-b bg-base-100/85 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-2 px-4 sm:gap-3">
          <Link
            href="/"
            className="group flex min-w-0 items-center gap-2.5 rounded-field px-1 py-1 font-semibold font-serif text-lg leading-none"
          >
            <LayoutGrid className="size-5 shrink-0 text-primary transition-transform group-hover:-rotate-6" />
            <span className="truncate">{t("app.name")}</span>
          </Link>

          <nav className="ml-2 hidden items-center gap-1 sm:flex">
            <Link href="/" className="btn btn-ghost btn-sm">
              {t("nav.dashboard")}
            </Link>
            <Link href="/connections" className="btn btn-ghost btn-sm">
              {t("nav.connections")}
            </Link>
            {admin && (
              <Link href="/admin/invites" className="btn btn-ghost btn-sm">
                {t("nav.invites")}
              </Link>
            )}
            {admin && (
              <Link href="/admin/settings" className="btn btn-ghost btn-sm">
                {t("nav.settings")}
              </Link>
            )}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-1">
            <span className="hidden text-base-content/60 text-sm sm:inline">
              {session.user.name}
            </span>
            <SignOutButton />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
    </div>
  );
}
