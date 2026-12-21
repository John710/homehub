"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { WidgetCaption, WidgetFreshness } from "@/widgets/widget-caption";

export interface BirthdayItem {
  id: string;
  name: string;
  date: string;
  inDays: number;
  turns: number;
  photoUrl: string | null;
  href?: string;
  treeTitle?: string;
}

/** Avatar with a fallback to the initial: the external image may be unavailable. */
function Avatar({ name, url }: { name: string; url: string | null }) {
  const [failed, setFailed] = useState(false);
  if (url && !failed) {
    return (
      // biome-ignore lint/performance/noImgElement: an external service serves the image
      <img
        src={url}
        alt=""
        className="size-8 shrink-0 rounded-full object-cover"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-base-200 text-xs">
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** The birthday list of the "familee" widget, under its caption (the mark plus the title). */
export function BirthdayList({
  items,
  title,
  showTitle = true,
  origin = "",
  icon,
  onRefresh,
  stale = false,
}: {
  items: BirthdayItem[];
  title?: string;
  /** The caption above the list: hidden when the owner turned it off. */
  showTitle?: boolean;
  origin?: string;
  stale?: boolean;
  icon?: string;
  /** Re-reads the list (the caption's refresh button). */
  onRefresh?: () => Promise<void> | void;
}) {
  const t = useTranslations();
  const dayLabel = (inDays: number) => {
    if (inDays <= 0) return t("birthdays.today");
    if (inDays === 1) return t("birthdays.tomorrow");
    return t("birthdays.inDays", { count: inDays });
  };

  const abs = (path: string | null | undefined): string | null => {
    if (!path) return null;
    return /^https?:\/\//i.test(path) ? path : `${origin}${path}`;
  };

  return (
    <div className="flex h-full flex-col gap-1">
      <WidgetCaption
        title={title ?? ""}
        showTitle={showTitle && Boolean(title || icon)}
        onRefresh={onRefresh}
        icon={icon ? <img src={icon} alt="" className="size-4 shrink-0" /> : null}
      />
      <WidgetFreshness stale={stale} />
      <ul className="hh-links flex min-h-0 flex-1 flex-col gap-0.5 overflow-auto">
        {items.map((item) => {
          const href = abs(item.href);
          const content = (
            <>
              <Avatar name={item.name} url={abs(item.photoUrl)} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm">{item.name}</span>
                <span className="truncate text-base-content/60 text-xs">
                  {dayLabel(item.inDays)} · {t("birthdays.turns", { count: item.turns })}
                  {item.treeTitle ? ` · ${item.treeTitle}` : ""}
                </span>
              </span>
            </>
          );
          return (
            <li key={item.id}>
              {href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="widget-no-drag flex items-center gap-2 rounded-field px-1 py-1 hover:bg-base-200"
                >
                  {content}
                </a>
              ) : (
                <span className="flex items-center gap-2 px-1 py-1">{content}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
