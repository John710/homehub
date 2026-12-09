import { LayoutGrid } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { Link } from "@/i18n/navigation";
import { CommandPalette, CommandPaletteButton } from "./command-palette";
import { NotificationBell } from "./notification-bell";
import { ProfileMenu } from "./profile-menu";

/** Верхняя панель (как site-header.tsx в familee). */
export async function SiteHeader({ name, image }: { name: string; image?: string | null }) {
  const t = await getTranslations();

  return (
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
            {t("nav.start")}
          </Link>
          <Link href="/pages" className="btn btn-ghost btn-sm">
            {t("nav.dashboard")}
          </Link>
          <Link href="/connections" className="btn btn-ghost btn-sm">
            {t("nav.connections")}
          </Link>
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-1">
          <CommandPaletteButton />
          <NotificationBell />
          <ProfileMenu name={name} image={image} />
          <LocaleSwitcher />
          <ThemeToggle />
        </div>
      </div>

      {/* Окно поиска смонтировано один раз, рядом с шапкой: сочетание работает на каждой странице. */}
      <CommandPalette />
    </header>
  );
}
