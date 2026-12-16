"use client";
import { LayoutGrid } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { HeaderAccount } from "@/components/layout/account-controls";
import { CommandPalette, CommandPaletteButton } from "@/components/layout/command-palette";
import { HeaderNotifications } from "@/components/layout/header-notifications";
import { SiteHeader } from "@/components/layout/site-header";
import { localizedPath } from "@/i18n/paths";
import type { PageSummary } from "@/lib/pages";
import { shellLabels } from "@/lib/shell-types";
export function AppHeader({
  name,
  image,
  pages = [],
  names,
}: {
  name: string;
  image?: string | null;
  pages?: PageSummary[];
  names: Record<string, string>;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const links = pages
    .filter((page) => !page.isStart)
    .map((page) => ({
      href: localizedPath(locale, `/p/${page.slug}`),
      label: `${page.icon ? `${page.icon} ` : ""}${page.title}`,
    }));
  return (
    <SiteHeader
      name={t("app.name")}
      icon={<LayoutGrid className="size-5 shrink-0" aria-hidden />}
      homeHref={localizedPath(locale, "/")}
      links={links}
      labels={shellLabels(useTranslations("shell"))}
      search={<CommandPaletteButton />}
      bell={<HeaderNotifications />}
      account={<HeaderAccount name={name} image={image} names={names} />}
    >
      <CommandPalette />
    </SiteHeader>
  );
}
