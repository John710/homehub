import en from "../../messages/en.json";
import ru from "../../messages/ru.json";

/**
 * Локализация. Словари лежат в корне проекта (messages/ru.json, messages/en.json —
 * как в familee): русский — источник ключей, английский обязан их покрывать.
 */
export const LOCALES = ["ru", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "ru";

export type MessageKey = keyof typeof ru;

export const messages: Record<Locale, Record<MessageKey, string>> = { ru, en };

export function isLocale(value: string | null | undefined): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

export function translate(locale: Locale, key: MessageKey): string {
  return messages[locale][key] ?? messages[DEFAULT_LOCALE][key];
}

export { LOCALE_NAMES } from "./locale-names";
