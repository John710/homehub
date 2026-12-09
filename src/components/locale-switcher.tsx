"use client";

/**
 * HomeHub — переключение языка.
 *
 * Используется на страницах входа (до авторизации); в самой панели выбор языка живёт
 * в меню профиля. Список языков берётся из src/i18n/routing.ts, поэтому новый язык
 * появляется здесь сам. Клиентский выпадающий список: закрывается при смене страницы,
 * клике вне и по Escape.
 */

import { Check, Languages } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { LOCALE_NAMES } from "@/i18n/locale-names";
import { usePathname, useRouter } from "@/i18n/navigation";
import { rememberLocale } from "@/i18n/remember-locale";
import { routing } from "@/i18n/routing";
import { cn } from "@/lib/utils";

export function LocaleSwitcher() {
  const t = useTranslations("language");
  const activeLocale = useLocale();
  const router = useRouter();
  const currentPath = usePathname();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const rootRef = useRef<HTMLDivElement>(null);
  // Escape возвращает фокус туда, где он был, как и положено меню.
  const buttonRef = useRef<HTMLButtonElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: смена страницы закрывает меню
  useEffect(() => {
    setOpen(false);
  }, [currentPath]);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function switchTo(locale: string) {
    setOpen(false);
    if (locale === activeLocale) return;
    await rememberLocale(locale);
    startTransition(() => {
      router.replace(currentPath, { locale });
    });
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        className={cn("btn btn-ghost btn-sm gap-2", isPending && "pointer-events-none")}
        aria-label={t("label")}
        aria-expanded={open}
        aria-controls={open ? "locale-menu" : undefined}
        title={t("label")}
        onClick={() => setOpen((value) => !value)}
      >
        <Languages className="size-4" />
        <span className="hidden font-medium text-xs uppercase tracking-wide sm:inline">
          {activeLocale}
        </span>
      </button>

      {open && (
        <ul
          id="locale-menu"
          className="menu absolute right-0 z-30 mt-2 w-48 rounded-box bg-base-100 p-2 shadow-lg ring-1 ring-base-300"
        >
          {routing.locales.map((locale) => (
            <li key={locale}>
              <button
                type="button"
                onClick={() => void switchTo(locale)}
                className="flex items-center justify-between gap-2"
                aria-current={locale === activeLocale ? "true" : undefined}
              >
                <span className="flex items-center gap-2">
                  <Languages className="size-4 text-base-content/60" aria-hidden="true" />
                  {LOCALE_NAMES[locale] ?? locale}
                </span>
                {locale === activeLocale && <Check className="size-4" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
