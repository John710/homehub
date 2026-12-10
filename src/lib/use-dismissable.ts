"use client";

/**
 * HomeHub — единая логика выпадающих элементов (меню, поповеры, HUD-меню):
 * открытие/закрытие, закрытие по клику вне, по Escape и при смене страницы.
 *
 * Используется всеми выпадашками, чтобы не дублировать обработчики.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "@/i18n/navigation";

export function useDismissable<T extends HTMLElement = HTMLDivElement>(onEscape?: () => void) {
  const [open, setOpen] = useState(false);
  const ref = useRef<T>(null);
  const pathname = usePathname();
  const escapeRef = useRef(onEscape);
  escapeRef.current = onEscape;

  const toggle = useCallback(() => setOpen((value) => !value), []);
  const close = useCallback(() => setOpen(false), []);

  // Переход на другую страницу закрывает выпадашку.
  // biome-ignore lint/correctness/useExhaustiveDependencies: закрываем именно по смене пути
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Клик вне или Escape закрывает.
  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        escapeRef.current?.();
      }
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return { open, setOpen, toggle, close, ref };
}
