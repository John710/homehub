"use client";

/**
 * HomeHub — the "Link" widget: the buttons of the panel.
 *
 * Two arrangements of the same list:
 *   · tiles — square tiles in a grid, exactly like the "Containers" widget draws its services
 *     (the "cards" and older "icons" views both draw this way now);
 *   · list  — one row per link, the mark beside the name.
 * Links may carry a group name: those sharing one sit under its subheading, in the order the
 * groups first appear. A caption sits above them, as the familee widget draws it. Optionally
 * each link carries an availability dot (checked through the proxy, like the status widget).
 */

import { ArrowUpRight, Link2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Tooltip } from "@/components/tooltip";
import { WidgetCaption } from "@/widgets/widget-caption";

interface LinkItem {
  url?: string;
  title?: string;
  icon?: string;
  group?: string;
  /** This link's own availability dot; absent inherits the widget-wide setting. */
  showStatus?: boolean;
}

function readLinks(config: Record<string, unknown>): LinkItem[] {
  return Array.isArray(config.links) ? (config.links as LinkItem[]) : [];
}

const IMAGE_RE = /^(\/|https?:\/\/)/i;
function isImageUrl(value: string): boolean {
  return IMAGE_RE.test(value);
}

/** The host of a link url (what the card shows under its name), or the url itself. */
function hostOf(url: string | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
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
    <span className={`${className} flex items-center justify-center font-semibold text-primary`}>
      {name.slice(0, 1).toUpperCase() || "🔗"}
    </span>
  );
}

/** The mark in its tinted tile — the tile is what makes cards, rows and tiles look alike. */
function IconTile({
  link,
  tileClass,
  markClass,
}: {
  link: LinkItem;
  tileClass: string;
  markClass: string;
}) {
  return (
    <span className={`flex shrink-0 items-center justify-center bg-base-200/70 ${tileClass}`}>
      <LinkMark link={link} className={markClass} />
    </span>
  );
}

type LinkState = "up" | "warn" | "down";

/** The availability of one link, checked through the proxy like the status widget does. */
function useLinkState(url: string | undefined, enabled: boolean): LinkState | null {
  const [state, setState] = useState<LinkState | null>(null);

  useEffect(() => {
    if (!enabled || !url) {
      setState(null);
      return;
    }
    let active = true;
    const check = async () => {
      try {
        const res = await fetch("/api/proxy", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ url, method: "HEAD" }),
        });
        const data = (await res.json().catch(() => ({}))) as { status?: number };
        if (!active) return;
        const status = typeof data.status === "number" ? data.status : 0;
        setState(
          status === 401 || status === 403 ? "warn" : status >= 200 && status < 400 ? "up" : "down",
        );
      } catch {
        if (active) setState("down");
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [url, enabled]);

  return state;
}

/** The availability dot of a link (only when the owner turned it on). */
function StatusDot({
  url,
  enabled,
  className = "",
}: {
  url: string | undefined;
  enabled: boolean;
  className?: string;
}) {
  const t = useTranslations();
  const state = useLinkState(url, enabled);
  if (!enabled) return null;
  const label =
    state === "up"
      ? t("status.available")
      : state === "warn"
        ? t("status.needsSignIn")
        : t("status.unavailable");
  return (
    <Tooltip label={label} className={className || "shrink-0"}>
      <span
        className={`inline-block size-2 rounded-full ${
          state === "up"
            ? "bg-success"
            : state === "warn"
              ? "bg-warning"
              : state === "down"
                ? "bg-error"
                : "bg-base-content/25"
        }`}
        aria-hidden
      />
    </Tooltip>
  );
}

interface LinkSection {
  /** The group subheading, or null for the ungrouped links. */
  name: string | null;
  links: LinkItem[];
}

/** Splits the links into their groups, in the order the groups first appear (ungrouped first-class). */
function sectionsOf(links: LinkItem[]): LinkSection[] {
  const sections: LinkSection[] = [];
  for (const link of links) {
    const name = link.group?.trim() ? link.group.trim() : null;
    let section = sections.find((candidate) => candidate.name === name);
    if (!section) {
      section = { name, links: [] };
      sections.push(section);
    }
    section.links.push(link);
  }
  return sections;
}

/** A group's subheading inside the widget, with how many links it holds. */
function Subheading({ name, count }: { name: string; count: number }) {
  return (
    <p className="flex items-center gap-1.5 px-1 pt-1 font-medium text-[10px] text-base-content/45 uppercase tracking-wide">
      <span className="truncate">{name}</span>
      <span className="rounded-full bg-base-200 px-1.5 py-px text-[9px] text-base-content/60 tabular-nums">
        {count}
      </span>
    </p>
  );
}

/**
 * One tile, as the "Containers" widget draws its services: the bare mark (an image, an emoji
 * or a letter tile), the status dot on its corner, the name under it. Both tile views
 * ("cards" and the older "icons") draw this way now.
 */
function TileLink({ link, showStatus }: { link: LinkItem; showStatus: boolean }) {
  const name = link.title || link.url || "";
  return (
    <Tooltip label={link.url ?? ""}>
      <a
        href={link.url || "#"}
        target="_blank"
        rel="noopener noreferrer"
        className="widget-no-drag flex flex-col items-center justify-center gap-1 rounded-field p-1 text-center hover:bg-base-200"
      >
        <span className="relative">
          {link.icon && isImageUrl(link.icon) ? (
            // biome-ignore lint/performance/noImgElement: our own route serves the image
            <img src={link.icon} alt="" className="size-8 rounded object-contain" />
          ) : link.icon ? (
            <span className="flex size-8 items-center justify-center text-2xl leading-none">
              {link.icon}
            </span>
          ) : (
            <span className="flex size-8 items-center justify-center rounded bg-base-200 text-xs font-semibold">
              {name.slice(0, 1).toUpperCase() || "🔗"}
            </span>
          )}
          {showStatus && (
            <StatusDot
              url={link.url}
              enabled={showStatus}
              className="absolute -right-0.5 -bottom-0.5 inline-flex"
            />
          )}
        </span>
        <span className="line-clamp-2 text-xs">{link.title || link.url}</span>
      </a>
    </Tooltip>
  );
}

/** One list row: the mark tile, the name with its host under it, status and a hover arrow. */
function ListLink({ link, showStatus }: { link: LinkItem; showStatus: boolean }) {
  return (
    <a
      href={link.url || "#"}
      target="_blank"
      rel="noopener noreferrer"
      className="widget-no-drag group flex items-center gap-2 rounded-field px-1.5 py-1.5 hover:bg-base-200/70"
    >
      <IconTile link={link} tileClass="size-8 rounded-lg p-1.5" markClass="size-5 text-base" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm">{link.title || link.url}</span>
        {link.title && (
          <span className="truncate text-base-content/50 text-xs">{hostOf(link.url)}</span>
        )}
      </span>
      <StatusDot url={link.url} enabled={showStatus} />
      <ArrowUpRight className="size-3.5 shrink-0 text-base-content/35 opacity-0 transition-opacity group-hover:opacity-100" />
    </a>
  );
}

export function LinkWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const links = readLinks(config);
  const view = config.view === "list" || config.view === "icons" ? config.view : "cards";
  const title = typeof config.title === "string" ? config.title : "";
  const showTitle = config.showTitle !== false;
  const showStatus = config.showStatus === true;
  const statusFor = (link: LinkItem) => link.showStatus ?? showStatus;
  const keyOf = (link: LinkItem) => `${link.url ?? ""}|${link.title ?? ""}|${link.icon ?? ""}`;
  const sections = sectionsOf(links);

  if (links.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-base-content/60 text-sm">
        {t("link.empty")}
      </div>
    );
  }

  const caption = (
    <WidgetCaption
      icon={<Link2 className="size-4" aria-hidden="true" />}
      title={title || t("widgetType.link")}
      showTitle={showTitle}
    />
  );

  if (view === "list") {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <div className="hh-links flex min-h-0 flex-1 flex-col overflow-auto">
          {sections.map((section) => (
            <div key={section.name ?? ""} className="flex flex-col">
              {section.name && <Subheading name={section.name} count={section.links.length} />}
              <ul className="flex flex-col">
                {section.links.map((link) => (
                  <li key={keyOf(link)}>
                    <ListLink link={link} showStatus={statusFor(link)} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Tiles ("cards" and the older "icons" alike): the container-style grid under subheadings.
  return (
    <div className="flex h-full flex-col gap-1">
      {caption}
      <div className="hh-links flex min-h-0 flex-1 flex-col gap-2 overflow-auto p-1">
        {sections.map((section) => (
          <div key={section.name ?? ""} className="flex flex-col gap-1">
            {section.name && <Subheading name={section.name} count={section.links.length} />}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(72px,1fr))] content-start gap-1">
              {section.links.map((link) => (
                <TileLink key={keyOf(link)} link={link} showStatus={statusFor(link)} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
