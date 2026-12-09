/**
 * HomeHub — страницы панели и движение выбора в палитре (Ctrl+K).
 *
 * Чистые функции, без React и БД: компонент и юнит-тесты читают один и тот же ответ —
 * какие страницы предлагаются, где стоит выбор и какая клавиша открывает окно.
 */

export type PaletteCommandKey = "dashboard" | "connections" | "profile" | "settings";

export type PaletteCommand = {
  key: PaletteCommandKey;
  /** Адрес без языкового префикса (его добавляет Link). */
  href: string;
};

/** Страницы панели в порядке, в котором их перечисляет окно. */
export const APP_COMMANDS: readonly PaletteCommand[] = [
  { key: "dashboard", href: "/" },
  { key: "connections", href: "/connections" },
  { key: "profile", href: "/profile" },
  { key: "settings", href: "/settings" },
];

/**
 * Выбор после стрелок, с заворотом через края. Пустой список не имеет выбора (-1).
 */
export function moveSelection(index: number, delta: number, count: number): number {
  if (count <= 0) return -1;
  return (((index + delta) % count) + count) % count;
}

/** Выбор после изменения списка: остаётся на элементе, который ещё есть. */
export function clampSelection(index: number, count: number): number {
  if (count <= 0) return -1;
  return Math.min(Math.max(index, 0), count - 1);
}

/** Элемент, который открывает Enter, или null, если список пуст. */
export function selectedItem<T>(items: readonly T[], index: number): T | null {
  if (index < 0 || index >= items.length) return null;
  return items[index] ?? null;
}

/** Части события клавиши, из которых читается сочетание, чтобы тесты писали его руками. */
export type PaletteShortcutEvent = {
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  code: string;
  key: string;
};

/**
 * Является ли событие открывающим окно: буква K с Ctrl или Cmd.
 *
 * `key` несёт букву текущей раскладки (в кириллице Ctrl+K приходит кириллической буквой),
 * тогда как `code` называет саму клавишу и читается как "KeyK" на любой раскладке.
 * Ctrl+Alt — это AltGr на многих раскладках, поэтому не сочетание.
 */
export function isPaletteShortcut(event: PaletteShortcutEvent): boolean {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return false;
  return event.code === "KeyK" || event.key.toLowerCase() === "k";
}
