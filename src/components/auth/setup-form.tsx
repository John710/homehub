"use client";
import { useTranslations } from "next-intl";
import { AccountForm } from "@/components/auth/account-form";
import { useOidcAction } from "@/components/auth/oidc-adapter";
import { registrationFields } from "@/components/auth/registration-fields";
import { useRouter } from "@/i18n/navigation";
import { isAccountLogin } from "@/lib/account-login";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-errors";
export function SetupForm({
  oidcProviderName,
  oidcFailed = false,
}: {
  oidcProviderName?: string;
  oidcFailed?: boolean;
}) {
  const t = useTranslations("suiteAuth");
  const tr = useTranslations();
  const router = useRouter();
  const start = useOidcAction("/", "/setup");
  return (
    <AccountForm
      title={t("setup")}
      hint={t("setupHint")}
      submitLabel={t("createAccount")}
      initialError={oidcFailed ? t("oidcFailed") : null}
      oidc={oidcProviderName ? { providerName: oidcProviderName, start } : undefined}
      fields={registrationFields(t, tr("registration.invalidLogin"))}
      onSubmit={async (values) => {
        if (!isAccountLogin(values.username)) throw new Error(tr("registration.invalidLogin"));
        const result = await authClient.signUp.email({
          name: values.username,
          username: values.username,
          email: values.email,
          password: values.password,
        });
        if (result.error) throw new Error(authErrorMessage(result.error, tr));
        const signedOut = await authClient.signOut();
        if (signedOut.error) throw new Error(authErrorMessage(signedOut.error, tr));
        router.replace("/sign-in");
        router.refresh();
      }}
    />
  );
}
