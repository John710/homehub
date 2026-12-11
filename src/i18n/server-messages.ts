/**
 * HomeHub — translating on the server for API responses.
 *
 * Route handlers live outside the [locale] segment, so next-intl cannot see the
 * path prefix. The locale is resolved from the locale cookie, then the referer
 * path (a fetch from an /en page carries it), then Accept-Language, then the
 * base language. Error codes from lib/http and lib/ssrf are translated here so
 * the libraries stay free of request context (and unit-testable); their English
 * messages remain the log/ fallback text.
 */

import { cookies, headers } from "next/headers";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { defaultLocale, localeCookieName, routing } from "./routing";

function isSupported(value: string | null | undefined): string | undefined {
  if (!value || !hasLocale(routing.locales, value)) return undefined;
  return value;
}

function fromAcceptLanguage(value: string | null): string | undefined {
  if (!value) return undefined;
  for (const part of value.split(",")) {
    const tag = part.split(";")[0]?.trim();
    const exact = isSupported(tag);
    if (exact) return exact;
    const base = isSupported(tag?.split("-")[0]);
    if (base) return base;
  }
  return undefined;
}

/** The language of the current API request, as the reader's browser presents it. */
export async function resolveServerLocale(): Promise<string> {
  const fromCookie = isSupported((await cookies()).get(localeCookieName)?.value);
  if (fromCookie) return fromCookie;

  const requestHeaders = await headers();
  const referer = requestHeaders.get("referer");
  if (referer) {
    try {
      const first = new URL(referer).pathname.split("/").filter(Boolean)[0];
      const fromReferer = isSupported(first);
      if (fromReferer) return fromReferer;
    } catch {
      // A malformed referer is ignored; the header below still applies.
    }
  }

  return fromAcceptLanguage(requestHeaders.get("accept-language")) ?? defaultLocale;
}

type MessageValues = Record<string, string | number | Date>;

/** A message-key translation in the requester's language. */
export async function translateServerMessage(key: string, values?: MessageValues): Promise<string> {
  const locale = await resolveServerLocale();
  const t = await getTranslations({ locale });
  return t(key, values);
}

/** A coded error (HttpError/SsrfError) as a localized message for the response body. */
export async function localizedErrorMessage(error: {
  message: string;
  code?: string;
  params?: MessageValues;
}): Promise<string> {
  if (!error.code) return error.message;
  return translateServerMessage(`errors.${error.code}`, error.params);
}
