import { en } from "@/messages/en";
import { type MessageKey, ru } from "@/messages/ru";

/**
 * Локализация. Словари лежат отдельными файлами (src/messages/ru.ts, en.ts):
 * русский — источник ключей, английский обязан их покрывать.
 */
export const LOCALES = ["ru", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "ru";

export const LOCALE_NAMES: Record<Locale, string> = {
  ru: "Русский",
  en: "English",
};

export const messages: Record<Locale, Record<MessageKey, string>> = { ru, en };

export function isLocale(value: string | null | undefined): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

export function translate(locale: Locale, key: MessageKey): string {
  return messages[locale][key] ?? messages[DEFAULT_LOCALE][key];
}

export type { MessageKey };
