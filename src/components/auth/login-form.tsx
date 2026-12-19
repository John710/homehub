"use client";
/** Application credential transport; field layout and challenge lifecycle are shared. */
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { CredentialForm } from "@/components/auth/account-form";
import { useOidcAction } from "@/components/auth/oidc-adapter";
import { authClient } from "@/lib/auth-client";
export function LoginForm({
  next = "/",
  oidcProviderName,
  oidcFailed = false,
}: {
  next?: string;
  oidcProviderName?: string;
  oidcFailed?: boolean;
}) {
  const t = useTranslations("suiteAuth");
  const router = useRouter();
  const start = useOidcAction(next, "/sign-in");
  return (
    <CredentialForm
      identifierLabel={t("email")}
      identifierType="email"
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
          const result = await authClient.signIn.email(
            { email: credentials.identifier, password: credentials.password },
            callbacks,
          );
          if (result.error)
            throw new Error(
              result.error.status === 429 ? t("tooManyAttempts") : t("invalidCredentials"),
            );
          if (challenge) return true;
        }
        router.replace(next);
        router.refresh();
        return false;
      }}
    />
  );
}
