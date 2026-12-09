"use client";

import { Languages } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { LOCALE_NAMES } from "@/i18n/locale-names";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { cn } from "@/lib/utils";

export function LocaleSwitcher() {
  const locale = useLocale();
  const t = useTranslations();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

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

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        className="btn btn-ghost btn-sm btn-circle"
        aria-label={t("language.label")}
        title={t("language.label")}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Languages className="size-4" />
      </button>

      {open && (
        <ul className="menu absolute right-0 z-30 mt-2 w-40 rounded-box bg-base-100 p-2 shadow-lg ring-1 ring-base-300">
          {routing.locales.map((code) => (
            <li key={code}>
              <button
                type="button"
                className={cn(code === locale && "menu-active")}
                onClick={() => {
                  setOpen(false);
                  router.replace(pathname, { locale: code });
                }}
              >
                {LOCALE_NAMES[code] ?? code}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
