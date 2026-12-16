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

import { getTranslations } from "next-intl/server";
import { resolveServerLocale } from "./server-locale";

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

/** API error code → its message key under `errors.*` (the codes the routes already returned). */
const CODE_KEYS: Record<string, string> = {
  UNAUTHORIZED: "unauthorized",
  VALIDATION: "validation",
  NOT_FOUND: "notFound",
  CONNECTION_NOT_FOUND: "connectionNotFound",
  UNAVAILABLE: "unavailable",
  FORBIDDEN: "forbidden",
  TOO_LARGE: "tooLarge",
  UNSUPPORTED_TYPE: "unsupportedType",
  UNKNOWN_TYPE: "unknownType",
  IN_USE: "inUse",
  HOST_UNREACHABLE: "hostUnreachable",
  WRONG_TYPE: "wrongType",
  NOT_ALLOWED: "notAllowed",
  ALREADY_EXISTS: "alreadyExists",
  START_PAGE: "startPage",
  NOT_DOCKER: "notDocker",
  INDEX_UNAVAILABLE: "indexUnavailable",
  CROWDSEC_LOGIN_FAILED: "crowdsecLoginFailed",
  SPEEDTEST_BUSY: "speedtestBusy",
  GEOIP_INVALID: "geoipInvalid",
};

/**
 * The uniform error body of the API: a stable code for machines, a localized message for
 * people, plus any extra fields the route already returned (validation issues, usedBy).
 */
export async function apiErrorBody(code: string, extra?: Record<string, unknown>) {
  const key = CODE_KEYS[code];
  return {
    error: code,
    message: key ? await translateServerMessage(`errors.${key}`) : code,
    ...extra,
  };
}
