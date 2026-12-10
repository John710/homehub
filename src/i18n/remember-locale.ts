import { localeCookieName } from "@/i18n/routing";

/** The part of the Cookie Store API used here. */
type CookieStoreLike = {
  set: (init: {
    name: string;
    value: string;
    path?: string;
    maxAge?: number;
    sameSite?: "lax" | "strict" | "none";
  }) => Promise<void>;
};

/**
 * Remembers the chosen language. It must happen before navigation: the base-language URL
 * without a prefix does not update the cookie by itself. Where the Cookie Store API exists, it is used;
 * otherwise a fallback through document.cookie.
 */
export async function rememberLocale(locale: string): Promise<void> {
  const store = (globalThis as { cookieStore?: CookieStoreLike }).cookieStore;
  if (store) {
    await store.set({
      name: localeCookieName,
      value: locale,
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
    return;
  }

  // biome-ignore lint/suspicious/noDocumentCookie: fallback for browsers without the Cookie Store API
  document.cookie = `${localeCookieName}=${locale}; path=/; max-age=31536000; samesite=lax`;
}
