import { LayoutGrid } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ThemeToggle } from "@/components/theme-toggle";
import { localeNames } from "@/i18n/locale-names";
import { Link } from "@/i18n/navigation";
import type { PageSummary } from "@/lib/pages";
import { CommandPalette, CommandPaletteButton } from "./command-palette";
import { NotificationBell } from "./notification-bell";
import { PagesNav } from "./pages-nav";
import { ProfileMenu } from "./profile-menu";

/** Top bar (as site-header.tsx in familee). */
export async function SiteHeader({
  name,
  image,
  pages = [],
}: {
  name: string;
  image?: string | null;
  pages?: PageSummary[];
}) {
  const t = await getTranslations();
  const names = await localeNames();

  return (
    <header className="sticky top-0 z-20 border-base-300 border-b bg-base-100/85 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-2 px-4 sm:gap-3">
        <Link
          href="/"
          className="group flex min-w-0 shrink-0 items-center gap-2.5 rounded-field px-1 py-1 font-semibold font-serif text-lg leading-none"
        >
          <LayoutGrid className="size-5 shrink-0 text-primary transition-transform group-hover:-rotate-6" />
          <span className="truncate">{t("app.name")}</span>
        </Link>

        <PagesNav pages={pages} />

        <div className="ml-auto flex shrink-0 items-center gap-1">
          <CommandPaletteButton />
          <NotificationBell />
          <ProfileMenu name={name} image={image} names={names} />
          <ThemeToggle />
        </div>
      </div>

      {/* The search dialog is mounted once, next to the header: the shortcut works on every page. */}
      <CommandPalette />
    </header>
  );
}
