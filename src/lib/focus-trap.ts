"use client";

/**
 * HomeHub — удержание клавиатуры внутри окна поверх страницы.
 *
 * Диалог модален, но страница под ним остаётся в документе: Tab на последней кнопке окна
 * увёл бы фокус на ссылку невидимой страницы, а следующий Enter сработал бы по странице, а
 * не по окну. Хук слушает Tab, пока окно открыто, и разворачивает фокус: за последним
 * контролом — на первый, за первым — на последний. Escape оставлен окну, которое знает,
 * что значит «закрыть»; окно регистрирует его через `useEscapeLayer`, чтобы при нескольких
 * слоях (палитра поверх другого окна) одно нажатие закрывало только верхний.
 *
 * Вызывающий хранит ref бокса с контролами (не затемнённого фона).
 */

import { type RefObject, useEffect, useRef } from "react";

/** Слои, слушающие Escape; последний открытый — в конце. */
const escapeLayers: symbol[] = [];

/**
 * Пока `open`, Escape вызывает `onEscape` — но только если это верхний зарегистрированный слой.
 * Обработчик может меняться на каждом рендере; слой держит своё место в стеке.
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

/** Что может взять фокус в диалоге. */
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

    // Окно берёт фокус при открытии и возвращает его контролу, который его открыл, при закрытии.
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
