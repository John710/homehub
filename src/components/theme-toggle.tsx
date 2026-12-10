"use client";

/**
 * HomeHub — выбор темы.
 *
 * Три состояния: светлая, тёмная и «как в системе». До монтирования настоящая тема
 * неизвестна (её ставит скрипт next-themes), поэтому иконка появляется только после
 * гидратации. Выпадающий список ведёт себя единообразно (см. useDismissable).
 */

import { Monitor, Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Tooltip } from "@/components/tooltip";
import { useDismissable } from "@/lib/use-dismissable";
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
  const { open, toggle, close, ref } = useDismissable();

  useEffect(() => {
    setMounted(true);
  }, []);

  const CurrentIcon = resolvedTheme === "dark" ? Moon : Sun;

  return (
    <div ref={ref} className="relative">
      <Tooltip label={t("theme")}>
        <button
          type="button"
          className="btn btn-ghost btn-sm btn-circle"
          aria-label={t("theme")}
          aria-expanded={open}
          onClick={toggle}
        >
          {mounted ? <CurrentIcon className="size-4" /> : <span className="size-4" />}
        </button>
      </Tooltip>

      {open && (
        <ul className="menu absolute right-0 z-30 mt-2 w-48 rounded-box bg-base-100 p-2 shadow-lg ring-1 ring-base-300">
          {OPTIONS.map(({ value, labelKey, Icon }) => (
            <li key={value}>
              <button
                type="button"
                onClick={() => {
                  close();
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
