import { cookies } from "next/headers";
import { DEFAULT_LOCALE, isLocale, type Locale, type MessageKey, translate } from "@/lib/i18n";

export const LOCALE_COOKIE = "locale";

/** Локаль из cookie (устанавливается переключателем языка), иначе — язык по умолчанию. */
export async function getLocale(): Promise<Locale> {
  const store = await cookies();
  const value = store.get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** Переводчик для серверных компонентов. */
export async function getT(): Promise<(key: MessageKey) => string> {
  const locale = await getLocale();
  return (key) => translate(locale, key);
}
