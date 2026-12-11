"use client";

/**
 * HomeHub — profile menu in the header.
 *
 * A client component: it closes on page change, outside click and Escape.
 * Language is a collapsible sub-item (shows the current code and expands on click),
 * so a list of many languages does not unfold at once.
 */

import {
  Check,
  ChevronDown,
  CircleAlert,
  Languages,
  Settings,
  Star,
  UserRound,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Tooltip } from "@/components/tooltip";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { rememberLocale } from "@/i18n/remember-locale";
import { routing } from "@/i18n/routing";
import { ISSUES_URL, REPOSITORY_URL } from "@/lib/app-version";
import { useDismissable } from "@/lib/use-dismissable";
import { cn } from "@/lib/utils";

export function ProfileMenu({
  name,
  image,
  names,
}: {
  name: string;
  image?: string | null;
  /** Language names in their own language, from the server (i18n/locale-names). */
  names?: Record<string, string>;
}) {
  const t = useTranslations();
  const activeLocale = useLocale();
  const router = useRouter();
  const currentPath = usePathname();
  const [langOpen, setLangOpen] = useState(false);
  const [, startTransition] = useTransition();
  const { open, toggle, ref } = useDismissable();

  // The menu is closed — the language sub-list is collapsed too.
  useEffect(() => {
    if (!open) setLangOpen(false);
  }, [open]);

  async function switchTo(locale: string) {
    if (locale === activeLocale) return;
    await rememberLocale(locale);
    startTransition(() => {
      router.replace(currentPath, { locale });
    });
  }

  return (
    <div ref={ref} className="relative">
      <Tooltip label={name}>
        <button
          type="button"
          className="btn btn-ghost btn-sm btn-circle"
          aria-label={t("nav.profile")}
          aria-expanded={open}
          onClick={toggle}
        >
          {image ? (
            // biome-ignore lint/performance/noImgElement: our own route serves the avatar
            <img src={image} alt={name} className="size-6 rounded-full object-cover" />
          ) : (
            <UserRound className="size-5" />
          )}
        </button>
      </Tooltip>

      {open && (
        <div className="card card-border absolute right-0 z-30 mt-2 w-64 overflow-hidden bg-base-100 shadow-lg">
          <div className="flex items-center gap-3 border-base-300 border-b px-4 py-3">
            <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/15 text-primary">
              {image ? (
                // biome-ignore lint/performance/noImgElement: our own route serves the avatar
                <img src={image} alt={name} className="size-9 object-cover" />
              ) : (
                <UserRound className="size-5" aria-hidden="true" />
              )}
            </span>
            <span className="min-w-0 truncate font-medium text-sm">{name}</span>
          </div>

          <ul className="flex flex-col p-1.5">
            <li>
              <Link
                href="/profile"
                className="flex items-center gap-3 rounded-field px-3 py-2 text-sm transition-colors hover:bg-base-200"
              >
                <UserRound className="size-4 text-base-content/60" aria-hidden="true" />
                {t("nav.profile")}
              </Link>
            </li>
            <li>
              <Link
                href="/settings"
                className="flex items-center gap-3 rounded-field px-3 py-2 text-sm transition-colors hover:bg-base-200"
              >
                <Settings className="size-4 text-base-content/60" aria-hidden="true" />
                {t("nav.settings")}
              </Link>
            </li>
            <li>
              <a
                href={REPOSITORY_URL}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-3 rounded-field px-3 py-2 text-sm transition-colors hover:bg-base-200"
              >
                <Star className="size-4 text-base-content/60" aria-hidden="true" />
                {t("github.star")}
              </a>
            </li>
            <li>
              <a
                href={ISSUES_URL}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-3 rounded-field px-3 py-2 text-sm transition-colors hover:bg-base-200"
              >
                <CircleAlert className="size-4 text-base-content/60" aria-hidden="true" />
                {t("github.issue")}
              </a>
            </li>
            <li className="mt-1 border-base-300 border-t pt-1">
              <button
                type="button"
                className="flex w-full items-center gap-3 rounded-field px-3 py-2 text-left text-sm transition-colors hover:bg-base-200"
                aria-expanded={langOpen}
                onClick={() => setLangOpen((value) => !value)}
              >
                <Languages className="size-4 text-base-content/60" aria-hidden="true" />
                <span className="flex-1">{t("language.label")}</span>
                <span className="text-base-content/60 text-xs uppercase">{activeLocale}</span>
                <ChevronDown
                  className={cn(
                    "size-4 text-base-content/60 transition-transform",
                    langOpen && "rotate-180",
                  )}
                  aria-hidden="true"
                />
              </button>
            </li>
            {langOpen && (
              <li>
                <ul className="flex max-h-64 flex-col overflow-y-auto pl-6">
                  {routing.locales.map((code) => (
                    <li key={code}>
                      <button
                        type="button"
                        onClick={() => void switchTo(code)}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 rounded-field px-3 py-2 text-left text-sm transition-colors hover:bg-base-200",
                          code === activeLocale && "menu-active",
                        )}
                        aria-current={code === activeLocale ? "true" : undefined}
                      >
                        {names?.[code] ?? code}
                        {code === activeLocale && <Check className="size-4" aria-hidden="true" />}
                      </button>
                    </li>
                  ))}
                </ul>
              </li>
            )}
          </ul>

          <ul className="flex flex-col border-base-300 border-t p-1.5">
            <li>
              <SignOutButton />
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}
