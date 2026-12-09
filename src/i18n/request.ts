/**
 * HomeHub — загрузка переводов на каждый запрос.
 *
 * Главное здесь — «мягкий» перевод: файл запрошенного языка накладывается поверх
 * базового. Если язык переведён лишь наполовину, остальные ключи спокойно берутся
 * из базового, а не превращаются в подписи вида "login.title" на экране.
 */

import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { defaultLocale, type Locale, routing } from "./routing";

/** Дерево переводов: значение — либо строка, либо вложенный раздел. */
type MessageTree = { [key: string]: string | MessageTree };

function isSection(value: unknown): value is MessageTree {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Накладывает override на base; пустые строки считаются «ещё не переведено». */
function withFallback(base: MessageTree, override: MessageTree): MessageTree {
  const result: MessageTree = { ...base };

  for (const [key, value] of Object.entries(override)) {
    const original = result[key];

    if (isSection(value)) {
      result[key] = isSection(original) ? withFallback(original, value) : value;
    } else if (typeof value === "string" && value.trim() !== "") {
      result[key] = value;
    }
  }

  return result;
}

async function loadMessages(locale: Locale): Promise<MessageTree> {
  const imported = (await import(`../../messages/${locale}.json`)) as { default: MessageTree };
  return imported.default;
}

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : defaultLocale;

  const fallback = await loadMessages(defaultLocale);
  const messages =
    locale === defaultLocale ? fallback : withFallback(fallback, await loadMessages(locale));

  return {
    locale,
    messages,

    /** Отсутствующий ключ — незавершённый перевод, а не поломка. */
    onError(error) {
      if (error.code === "MISSING_MESSAGE") {
        if (process.env.NODE_ENV !== "production") {
          console.warn(`[i18n] no translation: ${error.message}`);
        }
        return;
      }
      console.error(error);
    },

    getMessageFallback({ key }) {
      return key.split(".").at(-1) ?? key;
    },
  };
});
