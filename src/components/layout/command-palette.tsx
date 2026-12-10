"use client";

/**
 * HomeHub — the dialog opened with Ctrl+K: navigate across panel pages.
 *
 * Mounted once, next to the header, so the shortcut works on every page.
 * The keyboard is the point: Ctrl/Cmd+K opens, arrows move, Enter opens, Escape
 * closes. Tab stays inside (useFocusTrap). Data search comes later; for now the dialog
 * offers panel pages.
 */

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Tooltip } from "@/components/tooltip";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useEscapeLayer, useFocusTrap } from "@/lib/focus-trap";
import {
  APP_COMMANDS,
  clampSelection,
  isPaletteShortcut,
  moveSelection,
  selectedItem,
} from "@/lib/palette";

/** Window event from the header button; the dialog listens for it. */
export const OPEN_PALETTE_EVENT = "homehub:open-palette";

type Item = { key: string; label: string; href: string };

export function CommandPalette() {
  const t = useTranslations("palette");
  const router = useRouter();
  const pathname = usePathname();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);

  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useFocusTrap(boxRef, open);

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

  // Opening starts with an empty query and the cursor in the field.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setIndex(0);
    inputRef.current?.focus();
  }, [open]);

  useEscapeLayer(open, () => setOpen(false));

  const trimmed = query.trim().toLowerCase();
  const items: Item[] = APP_COMMANDS.filter(
    (command) => trimmed === "" || t(`commands.${command.key}`).toLowerCase().includes(trimmed),
  ).map((command) => ({
    key: `page-${command.key}`,
    label: t(`commands.${command.key}`),
    href: command.href,
  }));

  const selected = selectedItem(items, clampSelection(index, items.length));
  const nothingFound = trimmed !== "" && items.length === 0;

  function go(href: string) {
    setOpen(false);
    router.push(href);
  }

  function onFieldKey(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setIndex((value) => moveSelection(value, 1, items.length));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setIndex((value) => moveSelection(value, -1, items.length));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const item = selectedItem(items, clampSelection(index, items.length));
      if (item) go(item.href);
    }
  }

  if (!open) return null;

  // The dialog renders into <body>: the header has backdrop-blur, and a filter on an ancestor makes it
  // the containing block for position: fixed — inside the header the dialog would be a strip as tall as the header.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[10vh]">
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
          <Search className="size-4 shrink-0 text-base-content/60" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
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

          <ul className="flex flex-col">
            {items.map((item) => (
              <li key={item.key}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  onMouseEnter={() => setIndex(items.findIndex((one) => one.key === item.key))}
                  className={`flex flex-col gap-0.5 rounded-field px-3 py-2 ${
                    selected?.key === item.key ? "bg-base-200" : ""
                  }`}
                >
                  <span className="truncate font-medium text-sm">{item.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>,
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
