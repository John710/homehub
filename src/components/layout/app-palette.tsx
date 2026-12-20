"use client";
import {
  Activity,
  ArrowLeftRight,
  ArrowUpRight,
  Cake,
  Clock,
  CloudSun,
  Container,
  Copy,
  FilePlus2,
  House,
  LayoutGrid,
  Link2,
  ListChecks,
  Plug,
  Plus,
  Search,
  Server,
  Settings,
  StickyNote,
  SunMoon,
  User,
  Wallet,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
/** HomeHub search sources and domain commands; the dialog lifecycle and UI live in CommandPalette. */
import { type ReactNode, useCallback, useMemo } from "react";
import type { SearchItem } from "@/app/api/search/route";
import { useRouter } from "@/i18n/navigation";
import { copyText } from "@/lib/clipboard";
import { APP_COMMANDS } from "@/lib/palette";
import { matchesQuery } from "@/lib/search";
import {
  CommandPalette,
  CommandPaletteButton,
  type PaletteItem,
  type PaletteSection,
  paletteLabels,
} from "./command-palette";

function WidgetTypeIcon({ type }: { type?: string }) {
  const className = "size-4";
  if (!type) return <LayoutGrid className={className} />;
  if (type === "link") return <Link2 className={className} />;
  if (type === "note") return <StickyNote className={className} />;
  if (type === "checklist") return <ListChecks className={className} />;
  if (type === "clock") return <Clock className={className} />;
  if (type === "status") return <Activity className={className} />;
  if (type === "container") return <Container className={className} />;
  if (type === "system") return <Server className={className} />;
  if (type === "weather") return <CloudSun className={className} />;
  if (type === "familee") return <Cake className={className} />;
  if (type.startsWith("finapp")) return <Wallet className={className} />;
  if (type.startsWith("homeassistant")) return <House className={className} />;
  return <LayoutGrid className={className} />;
}

/** The icon of one palette row, by its group (and widget type where it has one). */
function itemIcon(item: PaletteItem): ReactNode {
  const className = "size-4";
  switch (item.group) {
    case "pages":
      return <LayoutGrid className={className} />;
    case "links":
      return <Link2 className={className} />;
    case "connections":
      return <Plug className={className} />;
    case "homeassistant":
      return <House className={className} />;
    case "finappTransactions":
      return <ArrowLeftRight className={className} />;
    case "commands":
      if (item.key === "cmd-profile") return <User className={className} />;
      if (item.key === "cmd-settings" || item.key === "cmd-newPage") {
        return item.key === "cmd-newPage" ? (
          <FilePlus2 className={className} />
        ) : (
          <Settings className={className} />
        );
      }
      if (item.key === "cmd-addWidget") return <Plus className={className} />;
      if (item.key === "cmd-toggleTheme") return <SunMoon className={className} />;
      return <LayoutGrid className={className} />;
    default:
      return <WidgetTypeIcon type={item.widgetType} />;
  }
}

const GROUP_LABEL_KEYS: Record<string, string> = {
  pages: "pages",
  links: "groupLinks",
  widgets: "groupWidgets",
  connections: "groupConnections",
  homeassistant: "groupHomeAssistant",
  finappTransactions: "groupFinApp",
  commands: "groupCommands",
};
export function AppPaletteButton() {
  return <CommandPaletteButton labels={paletteLabels(useTranslations("suitePalette"))} />;
}
export function AppPalette() {
  const t = useTranslations("palette");
  const labels = paletteLabels(useTranslations("suitePalette"));
  const router = useRouter();
  const { setTheme, resolvedTheme } = useTheme();
  const commands = useMemo<PaletteItem[]>(
    () => [
      ...APP_COMMANDS.map((command) => ({
        key: `cmd-${command.key}`,
        label: t(`commands.${command.key}`),
        group: "commands",
        action: "navigate",
        href: command.href,
      })),
      {
        key: "cmd-addWidget",
        label: t("commands.addWidget"),
        group: "commands",
        action: "addWidget",
      },
      {
        key: "cmd-toggleTheme",
        label: t("commands.toggleTheme"),
        group: "commands",
        action: "toggleTheme",
      },
      {
        key: "cmd-newPage",
        label: t("commands.newPage"),
        group: "commands",
        action: "navigate",
        href: "/settings",
      },
    ],
    [t],
  );
  const load = useCallback(
    async (query: string, signal: AbortSignal): Promise<PaletteSection[]> => {
      const filtered = commands.filter((item) => !query || matchesQuery(item.label, query));
      const sections: PaletteSection[] = filtered.length
        ? [{ key: "commands", label: t("groupCommands"), items: filtered }]
        : [];
      if (query.length < 2) return sections;
      const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal });
      if (!response.ok) throw new Error("Search failed");
      const data = (await response.json()) as { groups?: { key: string; items: SearchItem[] }[] };
      for (const group of data.groups ?? [])
        sections.push({
          key: group.key,
          label: GROUP_LABEL_KEYS[group.key] ? t(GROUP_LABEL_KEYS[group.key]) : group.key,
          items: group.items.map((item) => ({
            key: item.id,
            label: item.label,
            sublabel: item.sublabel,
            group: group.key,
            action: item.action,
            href: item.href,
            copyText: item.copyText,
            widgetType: item.widgetType,
          })),
        });
      return sections;
    },
    [commands, t],
  );
  const activate = useCallback(
    async (item: PaletteItem) => {
      if (item.action === "navigate") {
        if (item.href) router.push(item.href);
      } else if (item.action === "external") {
        if (item.href) window.open(item.href, "_blank", "noopener,noreferrer");
      } else if (item.action === "copy") {
        await copyText(item.copyText ?? item.label);
      } else if (item.action === "toggleTheme")
        setTheme(resolvedTheme === "dark" ? "light" : "dark");
      else if (item.action === "addWidget") {
        try {
          sessionStorage.setItem("homehub:open-picker", "1");
        } catch {
          /* The live event still works. */
        }
        router.push("/");
        window.setTimeout(() => window.dispatchEvent(new Event("homehub:open-picker")), 400);
      }
    },
    [router, setTheme, resolvedTheme],
  );
  return (
    <CommandPalette
      labels={labels}
      storageKey="homehub:palette-recents"
      load={load}
      activate={activate}
      renderIcon={itemIcon}
      legacyOpenEvent="homehub:open-palette"
    />
  );
}
