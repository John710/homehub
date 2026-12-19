"use client";
import { useTranslations } from "next-intl";
import { AccountForm } from "@/components/auth/account-form";
import { useOidcAction } from "@/components/auth/oidc-adapter";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-errors";
import { useRouter } from "@/i18n/navigation";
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
      fields={[
        { name: "name", label: t("name"), autoComplete: "name", required: true },
        { name: "email", label: t("email"), type: "email", autoComplete: "email", required: true },
        {
          name: "password",
          label: t("password"),
          type: "password",
          autoComplete: "new-password",
          required: true,
        },
        {
          name: "passwordConfirm",
          label: t("passwordConfirm"),
          type: "password",
          autoComplete: "new-password",
          required: true,
        },
      ]}
      onSubmit={async (values) => {
        const result = await authClient.signUp.email({
          name: values.name,
          email: values.email,
          password: values.password,
        });
        if (result.error) throw new Error(authErrorMessage(result.error, tr));
        router.replace("/");
        router.refresh();
      }}
    />
  );
}
