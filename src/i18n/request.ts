/** Shared next-intl request runtime. URL defaults and domain time-zone settings are adapter data. */
import { getRequestConfig } from "next-intl/server";
import {
  FALLBACK_LOCALE,
  type MessageTree,
  messageFallback,
  supportedLocale,
  withFallback,
} from "./core";
import { routing } from "./routing";
import { requestSettings } from "./settings";

async function loadMessages(locale: string): Promise<MessageTree> {
  const imported = (await import(`../../messages/${locale}.json`)) as { default: MessageTree };
  return imported.default;
}
export default getRequestConfig(async ({ requestLocale, locale: explicitLocale }) => {
  const requested = await requestLocale;
  const locale =
    supportedLocale(explicitLocale, routing.locales) ??
    supportedLocale(requested, routing.locales) ??
    FALLBACK_LOCALE;
  const base = await loadMessages(FALLBACK_LOCALE);
  const messages =
    locale === FALLBACK_LOCALE ? base : withFallback(base, await loadMessages(locale));
  return {
    locale,
    messages,
    ...requestSettings,
    onError(error) {
      if (error.code === "MISSING_MESSAGE") {
        if (process.env.NODE_ENV !== "production")
          console.warn(`[i18n] no translation: ${error.message}`);
        return;
      }
      console.error(error);
    },
    getMessageFallback: messageFallback,
  };
});
