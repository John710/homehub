"use client";

/**
 * HomeHub — the dialog opened with Ctrl+K: search across the whole panel.
 *
 * Mounted once, next to the header, so the shortcut works on every page. The keyboard is the
 * point: Ctrl/Cmd+K opens, arrows move, Enter opens, Escape closes. Tab stays inside
 * (useFocusTrap). With an empty query it offers the recent picks and the built-in commands;
 * typing asks /api/search (pages, links, widgets, connections, live Home Assistant entities
 * and FinApp transactions) and groups what comes back.
 */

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
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { SearchItem } from "@/app/api/search/route";
import { Tooltip } from "@/components/tooltip";
import { usePathname, useRouter } from "@/i18n/navigation";
import { useBodyScrollLock, useEscapeLayer, useFocusTrap } from "@/lib/focus-trap";
import {
  APP_COMMANDS,
  clampSelection,
  isPaletteShortcut,
  moveSelection,
  selectedItem,
} from "@/lib/palette";
import { matchesQuery } from "@/lib/search";
import { OverlayLayerContext, UI_LAYERS, useOverlayLayer } from "@/lib/ui-layers";

/** Window event from the header button; the dialog listens for it. */
export const OPEN_PALETTE_EVENT = "homehub:open-palette";
/** Window event the palette dispatches (and a mounted board listens for) to open the widget picker. */
export const OPEN_PICKER_EVENT = "homehub:open-picker";
const PICKER_FLAG = "homehub:open-picker";
const RECENTS_KEY = "homehub:palette-recents";

type PaletteAction = "navigate" | "external" | "copy" | "addWidget" | "toggleTheme";

interface PaletteItem {
  key: string;
  label: string;
  sublabel?: string;
  group: string;
  action: PaletteAction;
  href?: string;
  copyText?: string;
  widgetType?: string;
}

interface PaletteSection {
  key: string;
  label: string;
  items: PaletteItem[];
}

interface ServerGroup {
  key: string;
  items: SearchItem[];
}

const GROUP_LABEL_KEYS: Record<string, string> = {
  pages: "pages",
  links: "groupLinks",
  widgets: "groupWidgets",
  connections: "groupConnections",
  homeassistant: "groupHomeAssistant",
  finappTransactions: "groupFinApp",
  commands: "groupCommands",
  recents: "groupRecents",
};

/** The icon of a widget result, by its type. */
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

/** Copies text (with the textarea fallback for non-secure contexts). */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function loadRecents(): PaletteItem[] {
  try {
    const raw = window.localStorage.getItem(RECENTS_KEY);
    const parsed = raw ? (JSON.parse(raw) as PaletteItem[]) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function CommandPalette() {
  const t = useTranslations("palette");
  const router = useRouter();
  const pathname = usePathname();
  const { setTheme, resolvedTheme } = useTheme();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [serverGroups, setServerGroups] = useState<ServerGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [recents, setRecents] = useState<PaletteItem[]>([]);

  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef(0);

  const scope = useOverlayLayer(open, UI_LAYERS.palette);
  useFocusTrap(boxRef, open, scope.level, scope);
  useBodyScrollLock(open);

  // Ctrl+K and Cmd+K open and close the dialog from anywhere; the header button dispatches the event.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isPaletteShortcut(event)) return;
      event.preventDefault();
      setOpen((value) => !value);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpen);
    };
  }, []);

  // Navigating to another page closes the dialog.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the page change is what closes the dialog
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Opening starts with an empty query, fresh recents and the cursor in the field.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setIndex(0);
    setServerGroups([]);
    setRecents(loadRecents());
    inputRef.current?.focus();
  }, [open]);

  useEscapeLayer(open, () => setOpen(false), scope.level, scope);

  const trimmed = query.trim().toLowerCase();

  // Live search: debounced, and only the latest answer lands.
  useEffect(() => {
    if (!open || trimmed.length < 2) {
      setServerGroups([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const requestId = ++requestRef.current;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`);
          const data = res.ok ? ((await res.json()) as { groups?: ServerGroup[] }) : { groups: [] };
          if (requestRef.current === requestId) setServerGroups(data.groups ?? []);
        } catch {
          if (requestRef.current === requestId) setServerGroups([]);
        } finally {
          if (requestRef.current === requestId) setLoading(false);
        }
      })();
    }, 200);
    return () => window.clearTimeout(timer);
  }, [open, trimmed]);

  const localCommands = useMemo<PaletteItem[]>(
    () => [
      ...APP_COMMANDS.map((command) => ({
        key: `cmd-${command.key}`,
        label: t(`commands.${command.key}`),
        group: "commands",
        action: "navigate" as const,
        href: command.href,
      })),
      {
        key: "cmd-addWidget",
        label: t("commands.addWidget"),
        group: "commands",
        action: "addWidget" as const,
      },
      {
        key: "cmd-toggleTheme",
        label: t("commands.toggleTheme"),
        group: "commands",
        action: "toggleTheme" as const,
      },
      {
        key: "cmd-newPage",
        label: t("commands.newPage"),
        group: "commands",
        action: "navigate" as const,
        href: "/settings",
      },
    ],
    [t],
  );

  const sections = useMemo<PaletteSection[]>(() => {
    const groupLabel = (key: string) => (GROUP_LABEL_KEYS[key] ? t(GROUP_LABEL_KEYS[key]) : key);
    if (trimmed === "") {
      const out: PaletteSection[] = [];
      if (recents.length > 0) {
        out.push({ key: "recents", label: t("groupRecents"), items: recents });
      }
      out.push({ key: "commands", label: t("groupCommands"), items: localCommands });
      return out;
    }
    const out: PaletteSection[] = [];
    const commands = localCommands.filter((item) => matchesQuery(item.label, trimmed));
    if (commands.length > 0) {
      out.push({ key: "commands", label: t("groupCommands"), items: commands });
    }
    for (const group of serverGroups) {
      out.push({
        key: group.key,
        label: groupLabel(group.key),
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
    }
    return out;
  }, [trimmed, recents, localCommands, serverGroups, t]);

  const flat = useMemo(() => sections.flatMap((section) => section.items), [sections]);
  const selected = selectedItem(flat, clampSelection(index, flat.length));
  const nothingFound = trimmed.length >= 2 && !loading && flat.length === 0;

  function remember(item: PaletteItem) {
    try {
      const next = [item, ...loadRecents().filter((one) => one.key !== item.key)].slice(0, 6);
      window.localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
    } catch {
      // Private mode and friends: recents are a nicety, never a blocker.
    }
  }

  function activate(item: PaletteItem) {
    remember(item);
    switch (item.action) {
      case "navigate":
        setOpen(false);
        if (item.href) router.push(item.href);
        break;
      case "external":
        if (item.href) window.open(item.href, "_blank", "noopener,noreferrer");
        setOpen(false);
        break;
      case "copy":
        void copyText(item.copyText ?? item.label);
        setOpen(false);
        break;
      case "addWidget":
        try {
          window.sessionStorage.setItem(PICKER_FLAG, "1");
        } catch {
          // The event below still covers boards that are already mounted.
        }
        setOpen(false);
        router.push("/");
        window.setTimeout(() => window.dispatchEvent(new Event(OPEN_PICKER_EVENT)), 400);
        break;
      case "toggleTheme":
        setTheme(resolvedTheme === "dark" ? "light" : "dark");
        setOpen(false);
        break;
    }
  }

  function onFieldKey(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setIndex((value) => moveSelection(value, 1, flat.length));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setIndex((value) => moveSelection(value, -1, flat.length));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const item = selectedItem(flat, clampSelection(index, flat.length));
      if (item) activate(item);
    }
  }

  /** The label with the matched query highlighted (first occurrence). */
  function highlight(label: string): ReactNode {
    if (!trimmed) return label;
    const at = label.toLowerCase().indexOf(trimmed);
    if (at === -1) return label;
    return (
      <>
        {label.slice(0, at)}
        <mark className="rounded-sm bg-primary/25 text-inherit">
          {label.slice(at, at + trimmed.length)}
        </mark>
        {label.slice(at + trimmed.length)}
      </>
    );
  }

  if (!open) return null;

  // The dialog renders into <body>: the header has backdrop-blur, and a filter on an ancestor makes it
  // the containing block for position: fixed — inside the header the dialog would be a strip as tall as the header.
  return createPortal(
    <OverlayLayerContext.Provider value={scope}>
      <div
        style={{ zIndex: scope.level }}
        className="fixed inset-0 flex items-start justify-center bg-black/40 p-4 pt-[10vh]"
      >
        {/* The dark backdrop is a button, so clicking it closes the dialog, including from the keyboard. */}
        <button
          type="button"
          tabIndex={-1}
          aria-label={t("title")}
          className="absolute inset-0 cursor-default"
          onClick={() => setOpen(false)}
        />
        <div
          ref={boxRef}
          role="dialog"
          aria-modal="true"
          aria-label={t("title")}
          className="card card-border relative w-full max-w-lg gap-0 bg-base-100 p-0 shadow-xl"
        >
          <div className="flex items-center gap-3 border-base-300 border-b px-4 py-3">
            {loading ? (
              <span className="loading loading-spinner loading-xs shrink-0" aria-hidden="true" />
            ) : (
              <Search className="size-4 shrink-0 text-base-content/60" aria-hidden="true" />
            )}
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setIndex(0);
              }}
              onKeyDown={onFieldKey}
              placeholder={t("placeholder")}
              aria-label={t("placeholder")}
              autoComplete="off"
              className="w-full bg-transparent outline-none"
            />
          </div>

          <div className="max-h-[60vh] overflow-y-auto p-2">
            {nothingFound && (
              <p className="px-3 py-6 text-center text-base-content/60 text-sm">{t("empty")}</p>
            )}

            {trimmed === "" && (
              <p className="px-3 pt-2 pb-1 text-base-content/60 text-xs">{t("hint")}</p>
            )}

            {sections.map((section) => (
              <div key={section.key} className="flex flex-col">
                <p className="px-3 pt-2 pb-1 font-medium text-[10px] text-base-content/45 uppercase tracking-wide">
                  {section.label}
                </p>
                <ul className="flex flex-col">
                  {section.items.map((item) => {
                    const flatIndex = flat.findIndex((one) => one.key === item.key);
                    const isSelected = selected?.key === item.key;
                    return (
                      <li key={item.key}>
                        <button
                          type="button"
                          onMouseEnter={() => setIndex(flatIndex)}
                          onClick={() => activate(item)}
                          className={`flex w-full items-center gap-2.5 rounded-field px-3 py-2 text-left ${
                            isSelected ? "bg-base-200" : ""
                          }`}
                        >
                          <span className="shrink-0 text-base-content/50">{itemIcon(item)}</span>
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate font-medium text-sm">
                              {highlight(item.label)}
                            </span>
                            {item.sublabel && (
                              <span className="truncate text-base-content/50 text-xs">
                                {item.sublabel}
                              </span>
                            )}
                          </span>
                          {item.action === "external" && (
                            <ArrowUpRight className="size-3.5 shrink-0 text-base-content/35" />
                          )}
                          {item.action === "copy" && (
                            <Copy className="size-3.5 shrink-0 text-base-content/35" />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </OverlayLayerContext.Provider>,
    document.body,
  );
}

/** Header button: it only asks the dialog to open. */
export function CommandPaletteButton() {
  const t = useTranslations("palette");
  const [hint, setHint] = useState("Ctrl K");

  // The key is named as the reader's keyboard names it; set after the first frame.
  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform)) setHint("⌘K");
  }, []);

  return (
    <Tooltip label={t("open")}>
      <button
        type="button"
        className="btn btn-ghost btn-sm gap-2"
        aria-label={t("open")}
        onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
      >
        <Search className="size-4" aria-hidden="true" />
        <span className="hidden sm:inline">{t("openShort")}</span>
        <kbd className="hidden font-sans text-base-content/50 text-xs md:inline">{hint}</kbd>
      </button>
    </Tooltip>
  );
}
