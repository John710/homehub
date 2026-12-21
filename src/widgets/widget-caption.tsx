"use client";

/**
 * HomeHub — the caption line shared by the widgets: a small mark, the caption in uppercase
 * (as the familee widget draws it) and, for data widgets, a manual-refresh button on the right.
 * The caption text is the owner's label when set, else the widget's own name; `showTitle`
 * turns the whole line off.
 */

import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { useState } from "react";
import { Tooltip } from "@/components/tooltip";

export function WidgetCaption({
  icon,
  title,
  showTitle = true,
  onRefresh,
}: {
  icon: ReactNode;
  title: string;
  showTitle?: boolean;
  onRefresh?: () => Promise<void> | void;
}) {
  const t = useTranslations();
  const [busy, setBusy] = useState(false);
  if (!showTitle) return null;

  const refresh = async () => {
    if (!onRefresh || busy) return;
    setBusy(true);
    try {
      await onRefresh();
    } catch {
      // The widget's own error state says what failed; a refresh press stays quiet.
    } finally {
      setBusy(false);
    }
  };

  return (
    <p className="group/caption flex shrink-0 items-center gap-1.5 px-1 font-medium text-base-content/60 text-xs uppercase tracking-wide">
      <span className="flex shrink-0 items-center">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{title}</span>
      {onRefresh && (
        <Tooltip label={t("common.refresh")} className="shrink-0">
          <button
            type="button"
            aria-label={t("common.refresh")}
            className="widget-no-drag flex size-6 items-center justify-center rounded-full opacity-75 transition-opacity hover:bg-base-200 pointer-fine:pointer-events-none pointer-fine:opacity-0 pointer-fine:group-hover:pointer-events-auto pointer-fine:group-hover:opacity-100 pointer-fine:focus-visible:pointer-events-auto pointer-fine:focus-visible:opacity-100"
            onClick={() => void refresh()}
          >
            <RefreshCw className={`size-3.5 ${busy ? "animate-spin" : ""}`} />
          </button>
        </Tooltip>
      )}
    </p>
  );
}

/** The material remains visible when a later refresh fails. */
export function WidgetFreshness({ stale }: { stale: boolean }) {
  const t = useTranslations("common");
  return stale ? (
    <p role="status" className="shrink-0 px-1 text-warning text-xs">
      {t("staleData")}
    </p>
  ) : null;
}
