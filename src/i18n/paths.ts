/**
 * HomeHub — адреса для серверных редиректов.
 *
 * next/navigation redirect() ничего не знает о языке, поэтому серверный редирект
 * несёт префикс сам. Правило — из routing.ts ("as-needed"): у базового языка
 * префикса нет, у остальных есть.
 */

import { defaultLocale, type Locale } from "./routing";

export function localizedPath(locale: Locale, path: string): string {
  if (locale === defaultLocale) return path;
  return `/${locale}${path}`;
}
