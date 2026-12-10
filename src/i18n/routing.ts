/**
 * HomeHub — language list and routing rules.
 *
 * To add a language, put messages/<code>.json: the list is read from the file names
 * at build time (see next.config.ts). Untranslated keys come from the base
 * language (see src/i18n/request.ts).
 */

import { defineRouting } from "next-intl/routing";

/** Language codes (BCP 47): one per messages/*.json file. */
export const locales: string[] = JSON.parse(process.env.HOMEHUB_LOCALES ?? '["ru","en"]');

export type Locale = string;

/** Base language: it lives in the URL without a prefix. */
export const defaultLocale: Locale = "ru";

/** Cookie of the chosen language. */
export const localeCookieName = "homehub.locale";

export const routing = defineRouting({
  locales,
  defaultLocale,

  /** "as-needed": the base language is without a prefix (/), the others with it (/en). */
  localePrefix: "as-needed",

  localeCookie: {
    name: localeCookieName,
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  },

  /** The first visit follows the browser's Accept-Language. */
  localeDetection: true,
});
