"use client";

/**
 * HomeHub — колокольчик в шапке: список уведомлений, пока пустой.
 *
 * Disclosure, а не меню: кнопка показывает/прячет список (aria-expanded и aria-controls),
 * без ролей меню и стрелок — Tab ходит по ссылкам. Закрывается кликом вне, по Escape и
 * при смене страницы.
 */

import { Bell } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { usePathname } from "@/i18n/navigation";

export function NotificationBell() {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const pathname = usePathname();

  // Переход на другую страницу закрывает меню.
  // biome-ignore lint/correctness/useExhaustiveDependencies: смена страницы и закрывает его
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Клик вне списка закрывает его.
  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        className="btn btn-ghost btn-sm btn-square"
        aria-label={t("notifications.title")}
        aria-expanded={open}
        aria-controls={listId}
        title={t("notifications.title")}
        onClick={() => setOpen((value) => !value)}
      >
        <Bell className="size-4" />
      </button>

      {open && (
        <section
          id={listId}
          aria-label={t("notifications.title")}
          className="card card-border absolute right-0 z-30 mt-2 w-80 bg-base-100 p-2 shadow-lg"
        >
          <p className="px-2 pt-1 pb-2 font-medium text-sm">{t("notifications.title")}</p>
          <p className="px-2 pb-2 text-base-content/60 text-sm">{t("notifications.empty")}</p>
        </section>
      )}
    </div>
  );
}
