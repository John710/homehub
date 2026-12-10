"use client";

/**
 * HomeHub — keeping the keyboard inside a dialog above the page.
 *
 * The dialog is modal, but the page below it stays in the document: Tab on the dialog's last button
 * would move focus to a link of the invisible page, and the next Enter would act on the page, not
 * on the dialog. The hook listens for Tab while the dialog is open and wraps focus: after the last
 * control to the first, after the first to the last. Escape is left to the dialog, which knows
 * what "close" means; the dialog registers it through `useEscapeLayer`, so with several
 * layers (a palette over another dialog) one key press closes only the top one.
 *
 * The caller keeps the ref of the box with the controls (not the dimmed backdrop).
 */

import { type RefObject, useEffect, useRef } from "react";

/** Layers listening for Escape; the last opened one is at the end. */
const escapeLayers: symbol[] = [];

/**
 * While `open`, Escape calls `onEscape` — but only if this is the top registered layer.
 * The handler may change on every render; the layer keeps its place in the stack.
 */
export function useEscapeLayer(open: boolean, onEscape: () => void): void {
  const latest = useRef(onEscape);
  useEffect(() => {
    latest.current = onEscape;
  }, [onEscape]);

  useEffect(() => {
    if (!open) return;

    const layer = Symbol("escape-layer");
    escapeLayers.push(layer);

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (escapeLayers[escapeLayers.length - 1] !== layer) return;
      latest.current();
    };

    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      const at = escapeLayers.indexOf(layer);
      if (at !== -1) escapeLayers.splice(at, 1);
    };
  }, [open]);
}

/** What can take focus in the dialog. */
const FOCUSABLE = [
  "button:not([disabled])",
  "a[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

function focusableIn(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (element) => element.tabIndex >= 0,
  );
}

export function useFocusTrap(ref: RefObject<HTMLElement | null>, open: boolean): void {
  useEffect(() => {
    if (!open) return;

    // The dialog takes focus when opened and returns it to the control that opened it when closed.
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = ref.current;
    const first = root ? focusableIn(root)[0] : undefined;
    first?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;

      const box = ref.current;
      if (!box) return;

      const focusable = focusableIn(box);
      const firstControl = focusable[0];
      const lastControl = focusable[focusable.length - 1];
      if (!firstControl || !lastControl) return;

      const active = document.activeElement;
      const inside = box.contains(active);
      if (event.shiftKey && (active === firstControl || !inside)) {
        event.preventDefault();
        lastControl.focus();
      } else if (!event.shiftKey && (active === lastControl || !inside)) {
        event.preventDefault();
        firstControl.focus();
      }
    };

    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [ref, open]);
}
