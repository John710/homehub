/** Application identity and compatible URL representation; shared runtime lives in routing/client/core. */
export const locales: string[] = JSON.parse(process.env.HOMEHUB_LOCALES ?? '["en","ru"]');
export const defaultLocale: string = "ru";
export const localeCookieName = "homehub.locale";
export const localePrefix: "never" | "as-needed" = "as-needed";
export const legacyLocaleKey: string | null = null;
