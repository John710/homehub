"use client";

/**
 * HomeHub — переключение языка.
 *
 * Используется на страницах входа (до авторизации); в самой панели выбор языка живёт
 * в меню профиля. Список языков берётся из src/i18n/routing.ts, поэтому новый язык
 * появляется здесь сам. Поведение закрытия — см. useDismissable.
 */

import { Check, Languages } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useTransition } from "react";
import { Tooltip } from "@/components/tooltip";
import { LOCALE_NAMES } from "@/i18n/locale-names";
import { usePathname, useRouter } from "@/i18n/navigation";
import { rememberLocale } from "@/i18n/remember-locale";
import { routing } from "@/i18n/routing";
import { useDismissable } from "@/lib/use-dismissable";
import { cn } from "@/lib/utils";

export function LocaleSwitcher() {
  const t = useTranslations("language");
  const activeLocale = useLocale();
  const router = useRouter();
  const currentPath = usePathname();
  const [isPending, startTransition] = useTransition();
  // Escape возвращает фокус туда, где он был, как и положено меню.
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { open, toggle, close, ref } = useDismissable(() => buttonRef.current?.focus());

  async function switchTo(locale: string) {
    close();
    if (locale === activeLocale) return;
    await rememberLocale(locale);
    startTransition(() => {
      router.replace(currentPath, { locale });
    });
  }

  return (
    <div ref={ref} className="relative">
      <Tooltip label={t("label")}>
        <button
          ref={buttonRef}
          type="button"
          className={cn("btn btn-ghost btn-sm gap-2", isPending && "pointer-events-none")}
          aria-label={t("label")}
          aria-expanded={open}
          aria-controls={open ? "locale-menu" : undefined}
          onClick={toggle}
        >
          <Languages className="size-4" />
          <span className="hidden font-medium text-xs uppercase tracking-wide sm:inline">
            {activeLocale}
          </span>
        </button>
      </Tooltip>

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
