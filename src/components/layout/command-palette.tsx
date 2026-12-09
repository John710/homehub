"use client";

import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "@/components/providers/i18n-provider";

/**
 * Поиск по панели (палитра команд, Ctrl/Cmd+K). Сейчас ничего не индексирует —
 * показывает пустое состояние; сюда позже подключим страницы, виджеты и сервисы.
 */
export function CommandPalette() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <button
        type="button"
        className="btn btn-ghost btn-sm gap-2"
        title={t("search.label")}
        onClick={() => setOpen(true)}
      >
        <Search className="size-4" />
        <span className="hidden md:inline">{t("search.label")}</span>
        <kbd className="kbd kbd-sm hidden lg:inline-flex">Ctrl K</kbd>
      </button>

      {open && (
        <div className="modal modal-open" role="dialog">
          <div className="modal-box max-w-xl">
            <input
              className="input w-full"
              placeholder={t("search.placeholder")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="mt-4 text-base-content/60 text-sm">{t("search.empty")}</div>
            <div className="modal-action">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
                {t("common.close")}
              </button>
            </div>
          </div>
          <button
            type="button"
            className="modal-backdrop"
            aria-label={t("common.close")}
            onClick={() => setOpen(false)}
          >
            close
          </button>
        </div>
      )}
    </>
  );
}
