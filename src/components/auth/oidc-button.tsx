"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { defaultLocale } from "@/i18n/routing";
import { authClient } from "@/lib/auth-client";

/**
 * HomeHub — the "continue with your identity provider" button.
 *
 * Starts the better-auth social flow for the configured generic OIDC
 * provider. On success the provider redirects the browser back to
 * `callbackPath`; on failure better-auth redirects to `errorPath` with an
 * `error` query parameter, which the page turns into a message. The paths
 * get the current locale prefix (the default locale lives without one),
 * because the redirect happens on the server side of the OAuth round trip.
 */
export function OidcButton({
  providerName,
  callbackPath = "/",
  errorPath,
  onError,
}: {
  providerName: string;
  /** Where to land after a successful sign-in (locale-less path). */
  callbackPath?: string;
  /** Where better-auth sends the browser when the provider refuses. */
  errorPath: string;
  onError?: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [pending, setPending] = useState(false);

  function localized(path: string): string {
    return locale === defaultLocale ? path : `/${locale}${path}`;
  }

  async function onClick() {
    setPending(true);
    try {
      const { error } = await authClient.signIn.social({
        provider: "oidc",
        callbackURL: localized(callbackPath),
        errorCallbackURL: localized(errorPath),
      });
      // On success the browser is redirected away and this never runs.
      if (error) onError?.();
    } catch {
      onError?.();
    }
    setPending(false);
  }

  return (
    <button type="button" className="btn btn-outline w-full" disabled={pending} onClick={onClick}>
      {t("login.oidcWithProvider", { provider: providerName })}
    </button>
  );
}
