import { localeCookieName } from "@/i18n/routing";

/** Часть Cookie Store API, используемая здесь. */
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
 * Запоминает выбранный язык. Должно случиться до перехода: адрес базового языка без
 * префикса сам cookie не обновляет. Где есть Cookie Store API — используется он;
 * иначе запасной путь через document.cookie.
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

  // biome-ignore lint/suspicious/noDocumentCookie: запасной путь для браузера без Cookie Store API
  document.cookie = `${localeCookieName}=${locale}; path=/; max-age=31536000; samesite=lax`;
}
