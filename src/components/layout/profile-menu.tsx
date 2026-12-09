"use client";

/**
 * HomeHub — меню профиля в шапке.
 *
 * Клиентский компонент: закрывается при смене страницы, клике вне и по Escape.
 * Язык — сворачиваемый подпункт (показывает текущий код и раскрывается по клику),
 * чтобы список из многих языков не разворачивался сразу.
 */

import { Check, ChevronDown, Languages, Settings, UserRound } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { LOCALE_NAMES } from "@/i18n/locale-names";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { rememberLocale } from "@/i18n/remember-locale";
import { routing } from "@/i18n/routing";
import { cn } from "@/lib/utils";

export function ProfileMenu({ name, image }: { name: string; image?: string | null }) {
  const t = useTranslations();
  const activeLocale = useLocale();
  const router = useRouter();
  const currentPath = usePathname();
  const [open, setOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [, startTransition] = useTransition();
  const rootRef = useRef<HTMLDivElement>(null);

  // Переход на другую страницу закрывает меню.
  // biome-ignore lint/correctness/useExhaustiveDependencies: смена страницы и закрывает меню
  useEffect(() => {
    setOpen(false);
  }, [currentPath]);

  // Меню закрыто — подсписок языков тоже свёрнут.
  useEffect(() => {
    if (!open) setLangOpen(false);
  }, [open]);

  // Клик вне меню или Escape закрывает его.
  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function switchTo(locale: string) {
    if (locale === activeLocale) return;
    await rememberLocale(locale);
    startTransition(() => {
      router.replace(currentPath, { locale });
    });
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        className="btn btn-ghost btn-sm btn-circle"
        aria-label={t("nav.profile")}
        aria-expanded={open}
        title={name}
        onClick={() => setOpen((value) => !value)}
      >
        {image ? (
          // biome-ignore lint/performance/noImgElement: аватар отдаёт наш собственный роут
          <img src={image} alt={name} className="size-6 rounded-full object-cover" />
        ) : (
          <UserRound className="size-5" />
        )}
      </button>

      {open && (
        <div className="card card-border absolute right-0 z-30 mt-2 w-64 overflow-hidden bg-base-100 shadow-lg">
          <div className="flex items-center gap-3 border-base-300 border-b px-4 py-3">
            <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/15 text-primary">
              {image ? (
                // biome-ignore lint/performance/noImgElement: аватар отдаёт наш собственный роут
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
                        {LOCALE_NAMES[code] ?? code}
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
