"use client";
/** Better-auth OIDC transport for the shared account forms. */
import { useLocale } from "next-intl";
import { localizedPath } from "@/i18n/paths";
import { authClient } from "@/lib/auth-client";
export function useOidcAction(callbackPath = "/", errorPath = "/sign-in") {
  const locale = useLocale();
  return async () => {
    const result = await authClient.signIn.social({
      provider: "oidc",
      callbackURL: localizedPath(locale, callbackPath),
      errorCallbackURL: localizedPath(locale, errorPath),
    });
    if (result.error) throw new Error(result.error.message ?? "OIDC sign-in failed");
  };
}
