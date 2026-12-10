/**
 * HomeHub — URLs for server redirects.
 *
 * next/navigation redirect() knows nothing about the language, so a server redirect
 * carries the prefix itself. The rule comes from routing.ts ("as-needed"): the base language
 * has no prefix, the others do.
 */

import { defaultLocale, type Locale } from "./routing";

export function localizedPath(locale: Locale, path: string): string {
  if (locale === defaultLocale) return path;
  return `/${locale}${path}`;
}
