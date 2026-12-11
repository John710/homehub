"use client";

/**
 * HomeHub — a modal window, as in FinApp.
 *
 * The panel is drawn by the app (so it follows the theme); a click on the backdrop or Escape
 * closes it, and the page behind it is locked while it is open. The backdrop carries
 * `widget-no-drag` so a board behind the window does not start dragging.
 */

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect } from "react";

export function Modal({
  open = true,
  title,
  size = "md",
  onClose,
  children,
}: {
  /** A window that draws itself only when it is open may pass this; a caller that mounts it
   * conditionally can leave it out. */
  open?: boolean;
  title: string;
  size?: "md" | "lg";
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useTranslations();

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the backdrop closes the window
    <div
      className="widget-no-drag fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:items-center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`my-auto flex w-full flex-col gap-4 rounded-box border border-base-300 bg-base-100 p-5 shadow-lg ${
          size === "lg" ? "max-w-lg" : "max-w-md"
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold text-lg">{title}</h2>
          <button
            type="button"
            className="btn btn-circle btn-ghost btn-sm"
            onClick={onClose}
            aria-label={t("common.close")}
          >
            <X className="size-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
