"use client";
import { useTranslations } from "next-intl";
import { AccountForm } from "@/components/auth/account-form";
import { registrationFields } from "@/components/auth/registration-fields";
import { useRouter } from "@/i18n/navigation";
import { isAccountLogin } from "@/lib/account-login";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-errors";
export function InviteForm({ code, email }: { code: string; email: string | null }) {
  const t = useTranslations("suiteAuth");
  const tr = useTranslations();
  const router = useRouter();
  return (
    <AccountForm
      title={t("invite")}
      hint={t("inviteHint")}
      submitLabel={t("accept")}
      fields={registrationFields(t, tr("registration.invalidLogin"), email ?? undefined)}
      onSubmit={async (values) => {
        if (!isAccountLogin(values.username)) throw new Error(tr("registration.invalidLogin"));
        const registration = {
          name: values.username,
          username: values.username,
          email: values.email,
          password: values.password,
          inviteCode: code,
        };
        const result = await authClient.signUp.email(registration);
        if (result.error) throw new Error(authErrorMessage(result.error, tr));
        router.replace("/");
        router.refresh();
      }}
    />
  );
}
