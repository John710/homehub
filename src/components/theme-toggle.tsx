"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { value: "light", label: "Светлая", Icon: Sun },
  { value: "dark", label: "Тёмная", Icon: Moon },
  { value: "system", label: "Как в системе", Icon: Monitor },
] as const;

/**
 * Переключатель темы. До монтирования реальная тема неизвестна (её ставит
 * скрипт next-themes), поэтому иконка появляется только после гидратации.
 */
export function ThemeToggle() {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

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
        aria-label="Тема"
        title="Тема"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {mounted ? <CurrentIcon className="size-4" /> : <span className="size-4" />}
      </button>

      {open && (
        <ul className="menu absolute right-0 z-30 mt-2 w-48 rounded-box bg-base-100 p-2 shadow-lg ring-1 ring-base-300">
          {OPTIONS.map(({ value, label, Icon }) => (
            <li key={value}>
              <button
                type="button"
                className={cn(
                  "flex items-center gap-2",
                  mounted && theme === value && "menu-active",
                )}
                onClick={() => {
                  setOpen(false);
                  setTheme(value);
                }}
              >
                <Icon className="size-4" />
                {label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
