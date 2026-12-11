"use client";

/**
 * HomeHub — the "Link" widget: the buttons of the panel.
 *
 * Three arrangements of the same list:
 *   · cards — a wide tile per link, the icon above its name (the default);
 *   · list  — one row per link, the icon beside the name;
 *   · icons — square tiles in a grid, exactly like the "Containers" widget draws its services.
 * Links may carry a group name: those sharing one sit under its subheading, in the order the
 * groups first appear. A caption sits above them, as the familee widget draws it.
 */

import { Link2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Tooltip } from "@/components/tooltip";
import { WidgetCaption } from "@/widgets/widget-caption";

interface LinkItem {
  url?: string;
  title?: string;
  icon?: string;
  group?: string;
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

/** A group's subheading inside the widget. */
function Subheading({ children }: { children: string }) {
  return (
    <p className="px-1 pt-1 font-medium text-[10px] text-base-content/45 uppercase tracking-wide">
      {children}
    </p>
  );
}

export function LinkWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const links = readLinks(config);
  const view = config.view === "list" || config.view === "icons" ? config.view : "cards";
  const title = typeof config.title === "string" ? config.title : "";
  const showTitle = config.showTitle !== false;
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
              {section.name && <Subheading>{section.name}</Subheading>}
              <ul className="flex flex-col">
                {section.links.map((link) => (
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
          ))}
        </div>
      </div>
    );
  }

  // Icons and cards share the tile grid; icons are the square tiles as "Containers" draws them.
  return (
    <div className="flex h-full flex-col gap-1">
      {caption}
      <div className="hh-links flex min-h-0 flex-1 flex-col gap-2 overflow-auto p-1">
        {sections.map((section) => (
          <div key={section.name ?? ""} className="flex flex-col gap-1">
            {section.name && <Subheading>{section.name}</Subheading>}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(72px,1fr))] content-start gap-1">
              {section.links.map((link) => (
                <Tooltip key={keyOf(link)} label={link.url ?? ""}>
                  <a
                    href={link.url || "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="widget-no-drag flex flex-col items-center justify-center gap-1.5 rounded-field p-1.5 text-center hover:bg-base-200"
                  >
                    {view === "cards" && !(link.icon && isImageUrl(link.icon)) ? (
                      <span className="text-2xl leading-none">{link.icon || "🔗"}</span>
                    ) : (
                      <LinkMark link={link} className="size-8" />
                    )}
                    <span className="line-clamp-2 text-xs">{link.title || link.url}</span>
                  </a>
                </Tooltip>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
