"use client";

/**
 * HomeHub — выбор темы.
 *
 * Три состояния: светлая, тёмная и «как в системе». До монтирования настоящая тема
 * неизвестна (её ставит скрипт next-themes), поэтому иконка появляется только после
 * гидратации. Клиентский выпадающий список, как переключатель языка.
 */

import { Monitor, Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { value: "light", labelKey: "mode.light", Icon: Sun },
  { value: "dark", labelKey: "mode.dark", Icon: Moon },
  { value: "system", labelKey: "mode.system", Icon: Monitor },
] as const;

export function ThemeToggle() {
  const t = useTranslations("language");
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const currentPath = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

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
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const CurrentIcon = resolvedTheme === "dark" ? Moon : Sun;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        className="btn btn-ghost btn-sm btn-circle"
        aria-label={t("theme")}
        aria-expanded={open}
        title={t("theme")}
        onClick={() => setOpen((value) => !value)}
      >
        {mounted ? <CurrentIcon className="size-4" /> : <span className="size-4" />}
      </button>

      {open && (
        <ul className="menu absolute right-0 z-30 mt-2 w-48 rounded-box bg-base-100 p-2 shadow-lg ring-1 ring-base-300">
          {OPTIONS.map(({ value, labelKey, Icon }) => (
            <li key={value}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setTheme(value);
                }}
                className={cn(
                  "flex items-center gap-2",
                  mounted && theme === value && "menu-active",
                )}
                aria-current={mounted && theme === value ? "true" : undefined}
              >
                <Icon className="size-4" />
                {t(labelKey)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
