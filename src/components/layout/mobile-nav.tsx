"use client";

import { House, LayoutGrid, PanelsTopLeft, Star } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { type MobileTab, MobileTabBar } from "@/components/layout/mobile-tab-bar";
import { Modal } from "@/components/modal";
import { localizedPath } from "@/i18n/paths";
import type { PageSummary } from "@/lib/pages";

const favoriteLimit = 3;

export function MobileNav({ pages, userId }: { pages: PageSummary[]; userId: string }) {
  const t = useTranslations();
  const locale = useLocale();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const storageKey = `homehub:mobile-favorites:${userId}`;

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      if (Array.isArray(saved))
        setFavoriteIds(saved.filter((id) => typeof id === "string").slice(0, favoriteLimit));
    } catch {
      // The page chooser works without preferences.
    }
  }, [storageKey]);

  const panels = pages.filter((page) => !page.isStart);
  const favorites = panels.filter((page) => favoriteIds.includes(page.id));
  const hrefFor = (page: PageSummary) =>
    localizedPath(locale, `/p/${encodeURIComponent(page.slug)}`);
  const home = localizedPath(locale, "/");

  function toggle(page: PageSummary) {
    const current = favorites.map(({ id }) => id);
    if (!current.includes(page.id) && current.length >= favoriteLimit) return;
    const next = current.includes(page.id)
      ? current.filter((id) => id !== page.id)
      : [...current, page.id];
    setFavoriteIds(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // The selected tabs still apply for the current session.
    }
  }

  const tabs: MobileTab[] = [
    { id: "home", href: home, label: t("nav.start"), icon: House, active: pathname === home },
    ...favorites.map((page) => ({
      id: page.id,
      href: hrefFor(page),
      label: page.title,
      icon: PanelsTopLeft,
      active: pathname === hrefFor(page),
    })),
    {
      id: "panels",
      label: t("mobileNav.allPanels"),
      icon: LayoutGrid,
      expanded: open,
      popup: "dialog",
      onClick: () => setOpen(true),
      active:
        panels.some((page) => hrefFor(page) === pathname) &&
        !favorites.some((page) => hrefFor(page) === pathname),
    },
  ];

  return (
    <>
      <MobileTabBar label={t("shell.navigation")} tabs={tabs} />
      {open && (
        <Modal title={t("mobileNav.allPanels")} onClose={() => setOpen(false)}>
          {panels.length > 0 ? (
            <ul className="divide-y divide-base-300">
              {panels.map((page) => {
                const favorite = favoriteIds.includes(page.id);
                const href = hrefFor(page);
                return (
                  <li key={page.id} className="flex items-center gap-2 py-1">
                    <Link
                      href={href}
                      aria-current={pathname === href ? "page" : undefined}
                      onClick={() => setOpen(false)}
                      className="min-w-0 flex-1 break-words py-2 hover:text-primary"
                    >
                      {page.icon && <span aria-hidden>{page.icon} </span>}
                      {page.title}
                    </Link>
                    <button
                      type="button"
                      className="btn btn-ghost btn-square"
                      aria-label={t("mobileNav.favorite", { page: page.title })}
                      aria-pressed={favorite}
                      disabled={!favorite && favorites.length >= favoriteLimit}
                      onClick={() => toggle(page)}
                    >
                      <Star
                        className={`size-5 ${favorite ? "fill-primary text-primary" : ""}`}
                        aria-hidden
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-base-content/70">{t("mobileNav.noPanels")}</p>
          )}
          {favorites.length >= favoriteLimit && (
            <p className="text-sm text-base-content/70">{t("mobileNav.favoriteLimit")}</p>
          )}
        </Modal>
      )}
    </>
  );
}
