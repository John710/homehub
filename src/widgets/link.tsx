"use client";

/**
 * HomeHub — the "Link" widget: the buttons of the panel.
 *
 * Three arrangements of the same list:
 *   · cards — a wide tile per link, the icon above its name (the default);
 *   · list  — one row per link, the icon beside the name;
 *   · icons — square tiles in a grid, exactly like the "Containers" widget draws its services.
 * A caption (with the link mark) can sit above them, as the familee widget does.
 */

import { Link2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Tooltip } from "@/components/tooltip";

interface LinkItem {
  url?: string;
  title?: string;
  icon?: string;
}

function readLinks(config: Record<string, unknown>): LinkItem[] {
  return Array.isArray(config.links) ? (config.links as LinkItem[]) : [];
}

const IMAGE_RE = /^(\/|https?:\/\/)/i;
function isImageUrl(value: string): boolean {
  return IMAGE_RE.test(value);
}

/** The mark of a link: its image, its emoji, or the first letter of its name. */
function LinkMark({ link, className }: { link: LinkItem; className: string }) {
  const name = link.title || link.url || "";
  if (link.icon) {
    return isImageUrl(link.icon) ? (
      // biome-ignore lint/performance/noImgElement: our own route serves the image
      <img src={link.icon} alt="" className={`${className} rounded object-contain`} />
    ) : (
      <span className={`${className} flex items-center justify-center leading-none`}>
        {link.icon}
      </span>
    );
  }
  return (
    <span className={`${className} flex items-center justify-center rounded bg-base-200 text-xs`}>
      {name.slice(0, 1).toUpperCase() || "🔗"}
    </span>
  );
}

export function LinkWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const links = readLinks(config);
  const view = config.view === "list" || config.view === "icons" ? config.view : "cards";
  const title = typeof config.title === "string" ? config.title : "";
  const keyOf = (link: LinkItem) => `${link.url ?? ""}|${link.title ?? ""}|${link.icon ?? ""}`;

  if (links.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-base-content/60 text-sm">
        {t("link.empty")}
      </div>
    );
  }

  const caption = title ? (
    <p className="flex items-center gap-1.5 px-1 font-medium text-base-content/60 text-xs uppercase tracking-wide">
      <Link2 className="size-4 shrink-0" aria-hidden="true" />
      <span className="truncate">{title}</span>
    </p>
  ) : null;

  if (view === "list") {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <ul className="hh-links flex min-h-0 flex-1 flex-col overflow-auto">
          {links.map((link) => (
            <li key={keyOf(link)}>
              <a
                href={link.url || "#"}
                target="_blank"
                rel="noopener noreferrer"
                className="widget-no-drag flex items-center gap-2 rounded-field px-2 py-1.5 hover:bg-base-200"
              >
                {link.icon ? <LinkMark link={link} className="size-5 shrink-0" /> : null}
                <span className="truncate text-sm">{link.title || link.url}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  // Icons: the same grid the "Containers" widget uses for its services.
  if (view === "icons") {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <div className="hh-links grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(72px,1fr))] content-start gap-1 overflow-auto p-1">
          {links.map((link) => (
            <Tooltip key={keyOf(link)} label={link.url ?? ""}>
              <a
                href={link.url || "#"}
                target="_blank"
                rel="noopener noreferrer"
                className="widget-no-drag flex flex-col items-center justify-center gap-1.5 rounded-field p-1.5 text-center hover:bg-base-200"
              >
                <LinkMark link={link} className="size-8" />
                <span className="line-clamp-2 text-xs">{link.title || link.url}</span>
              </a>
            </Tooltip>
          ))}
        </div>
      </div>
    );
  }

  // Cards: as many columns as fit the widget's width.
  return (
    <div className="flex h-full flex-col gap-1">
      {caption}
      <div className="hh-links grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(72px,1fr))] content-start gap-1 overflow-auto">
        {links.map((link) => (
          <a
            key={keyOf(link)}
            href={link.url || "#"}
            target="_blank"
            rel="noopener noreferrer"
            className="widget-no-drag flex flex-col items-center justify-center gap-1 rounded-field p-1 text-center hover:bg-base-200"
          >
            {link.icon && isImageUrl(link.icon) ? (
              // biome-ignore lint/performance/noImgElement: our own route serves the image
              <img src={link.icon} alt="" className="size-8 rounded object-cover" />
            ) : (
              <span className="text-2xl leading-none">{link.icon || "🔗"}</span>
            )}
            <span className="line-clamp-2 text-xs">{link.title || link.url}</span>
          </a>
        ))}
      </div>
    </div>
  );
}
