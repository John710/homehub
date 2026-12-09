import { LayoutGrid } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CommandPalette } from "@/components/command-palette";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { NotificationBell } from "@/components/notifications-menu";
import { ProfileMenu } from "@/components/profile-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { auth } from "@/lib/auth";
import { getT } from "@/lib/locale";
import { APP_VERSION } from "@/lib/version";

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
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-1">
            <CommandPalette />
            <NotificationBell />
            <ProfileMenu name={session.user.name} />
            <LocaleSwitcher />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>

      <footer className="border-base-300 border-t px-4 py-6 text-base-content/60 text-xs">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-center gap-x-4 gap-y-1 text-center sm:justify-between sm:text-left">
          <p>{t("footer.note")}</p>
          <span>v{APP_VERSION}</span>
        </div>
      </footer>
    </div>
  );
}
