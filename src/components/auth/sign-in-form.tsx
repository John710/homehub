"use client";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CredentialForm } from "@/components/auth/account-form";
/** Application credential transport; field layout and challenge lifecycle are shared. */
import { AccountMailForm } from "@/components/auth/account-mail-form";
import { useOidcAction } from "@/components/auth/oidc-adapter";
import { localizedPath } from "@/i18n/paths";
import { authClient } from "@/lib/auth-client";
export function SignInForm({
  next = "/",
  oidcProviderName,
  oidcFailed = false,
}: {
  next?: string;
  oidcProviderName?: string;
  oidcFailed?: boolean;
}) {
  const t = useTranslations("suiteAuth");
  const locale = useLocale();
  const router = useRouter();
  const start = useOidcAction(next, "/sign-in");
  return (
    <>
      <CredentialForm
        identifierLabel={t("emailOrUsername")}
        initialError={oidcFailed ? t("oidcFailed") : null}
        oidc={oidcProviderName ? { providerName: oidcProviderName, start } : undefined}
        authenticate={async (credentials, verification) => {
          if (verification) {
            const result = verification.backup
              ? await authClient.twoFactor.verifyBackupCode({
                  code: verification.code,
                  trustDevice: verification.trustDevice,
                })
              : await authClient.twoFactor.verifyTotp({
                  code: verification.code,
                  trustDevice: verification.trustDevice,
                });
            if (result.error) throw new Error(t("verificationFailed"));
          } else {
            let challenge = false;
            const callbacks = {
              onSuccess: (ctx: { data?: { twoFactorRedirect?: boolean } | null }) => {
                challenge = ctx.data?.twoFactorRedirect === true;
              },
            };
            const result = credentials.identifier.includes("@")
              ? await authClient.signIn.email(
                  { email: credentials.identifier, password: credentials.password },
                  callbacks,
                )
              : await authClient.signIn.username(
                  { username: credentials.identifier, password: credentials.password },
                  callbacks,
                );
            if (result.error)
              throw new Error(
                result.error.status === 429 ? t("tooManyAttempts") : t("invalidCredentials"),
              );
            if (challenge) return true;
          }
          router.replace(localizedPath(locale, next));
          router.refresh();
          return false;
        }}
      />
      <AccountMailForm mode="recover" />
    </>
  );
}
