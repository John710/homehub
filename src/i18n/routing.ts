/**
 * HomeHub — список языков и правила маршрутизации.
 *
 * Чтобы добавить язык, положите messages/<код>.json: список читается из имён файлов
 * на этапе сборки (см. next.config.ts). Непереведённые ключи берутся из базового
 * языка (см. src/i18n/request.ts).
 */

import { defineRouting } from "next-intl/routing";

/** Коды языков (BCP 47): по одному на файл messages/*.json. */
export const locales: string[] = JSON.parse(process.env.HOMEHUB_LOCALES ?? '["ru","en"]');

export type Locale = string;

/** Базовый язык: он живёт в URL без префикса. */
export const defaultLocale: Locale = "ru";

/** Cookie выбранного языка. */
export const localeCookieName = "homehub.locale";

export const routing = defineRouting({
  locales,
  defaultLocale,

  /** "as-needed": базовый язык — без префикса (/), остальные — с ним (/en). */
  localePrefix: "as-needed",

  localeCookie: {
    name: localeCookieName,
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  },

  /** Первый визит следует за Accept-Language браузера. */
  localeDetection: true,
});
