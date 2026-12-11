/**
 * HomeHub — loading translations on every request.
 *
 * The key thing here is the "soft" translation: the requested language's file is layered on top of
 * the base. If a language is only half translated, the remaining keys are quietly taken
 * from the base instead of turning into labels like "login.title" on screen.
 */

import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { defaultLocale, type Locale, routing } from "./routing";

/** Translation tree: a value is either a string or a nested section. */
type MessageTree = { [key: string]: string | MessageTree };

function isSection(value: unknown): value is MessageTree {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Layers override on top of base; empty strings count as "not translated yet". */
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

export default getRequestConfig(async ({ requestLocale, locale: explicitLocale }) => {
  const requested = await requestLocale;
  // An explicit locale (a route handler asking in the reader's language) wins over the path.
  const locale =
    explicitLocale && hasLocale(routing.locales, explicitLocale)
      ? explicitLocale
      : hasLocale(routing.locales, requested)
        ? requested
        : defaultLocale;

  const fallback = await loadMessages(defaultLocale);
  const messages =
    locale === defaultLocale ? fallback : withFallback(fallback, await loadMessages(locale));

  return {
    locale,
    messages,

    /** A missing key is an incomplete translation, not a failure. */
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
