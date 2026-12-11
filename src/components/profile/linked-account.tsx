"use client";

/**
 * HomeHub — linking the identity-provider sign-in to this account.
 *
 * An invited user whose provider email is verified is linked automatically on
 * the first provider sign-in. This section is the manual path for accounts
 * the provider did not auto-link (different or unverified email): linking
 * while already signed in proves ownership of the local account, and
 * unlinking is offered only while a password remains as a fallback.
 */

import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useConfirm } from "@/components/providers/confirm-provider";
import { useRouter } from "@/i18n/navigation";
import { defaultLocale } from "@/i18n/routing";
import { authClient } from "@/lib/auth-client";

export function LinkedAccountSection({
  providerName,
  linkedAccountId,
  hasPassword,
}: {
  providerName: string;
  /** The account row id of the linked provider account, when linked. */
  linkedAccountId?: string;
  hasPassword: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const confirm = useConfirm();
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();

  function localized(path: string): string {
    return locale === defaultLocale ? path : `/${locale}${path}`;
  }

  function onLink() {
    setError(false);
    startTransition(async () => {
      const { error: linkError } = await authClient.linkSocial({
        provider: "oidc",
        callbackURL: localized("/profile"),
        errorCallbackURL: localized("/profile"),
      });
      if (linkError) setError(true);
      // On success the browser is redirected away and this never runs.
    });
  }

  async function onUnlink() {
    if (!linkedAccountId) return;
    const ok = await confirm({
      title: t("profile.unlinkSignInTitle"),
      description: t("profile.unlinkSignInDescription", { provider: providerName }),
      confirmLabel: t("profile.unlinkSignIn"),
      danger: true,
    });
    if (!ok) return;
    setError(false);
    startTransition(async () => {
      const { error: unlinkError } = await authClient.unlinkAccount({
        accountId: linkedAccountId,
      });
      if (unlinkError) {
        setError(true);
        return;
      }
      router.refresh();
    });
  }

  return (
    <section className="flex flex-col gap-3 rounded-box border border-base-300 bg-base-100 px-4 py-3">
      <h2 className="font-semibold font-serif text-lg">{t("profile.signInMethod")}</h2>
      {linkedAccountId ? (
        <>
          <p className="text-sm text-base-content/70">
            {t("profile.signInLinked", { provider: providerName })}
          </p>
          {hasPassword && (
            <button
              type="button"
              className="btn btn-outline btn-error self-start"
              disabled={pending}
              onClick={onUnlink}
            >
              {t("profile.unlinkSignIn")}
            </button>
          )}
        </>
      ) : (
        <>
          <p className="text-sm text-base-content/70">
            {t("profile.signInNotLinked", { provider: providerName })}
          </p>
          <button
            type="button"
            className="btn btn-outline self-start"
            disabled={pending}
            onClick={onLink}
          >
            {t("profile.linkSignIn", { provider: providerName })}
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="text-error text-sm">
          {t("profile.saveFailed")}
        </p>
      )}
    </section>
  );
}
