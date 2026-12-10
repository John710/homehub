"use client";

/**
 * HomeHub — the header bell: a notifications list, empty for now.
 *
 * A disclosure, not a menu: the button shows/hides the list (aria-expanded and aria-controls),
 * with no menu roles or arrows — Tab walks the links. For close behavior see useDismissable.
 */

import { Bell } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { Tooltip } from "@/components/tooltip";
import { useDismissable } from "@/lib/use-dismissable";

export function NotificationBell() {
  const t = useTranslations();
  const listId = useId();
  const { open, toggle, ref } = useDismissable();

  return (
    <div ref={ref} className="relative">
      <Tooltip label={t("notifications.title")}>
        <button
          type="button"
          className="btn btn-ghost btn-sm btn-square"
          aria-label={t("notifications.title")}
          aria-expanded={open}
          aria-controls={listId}
          onClick={toggle}
        >
          <Bell className="size-4" />
        </button>
      </Tooltip>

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
