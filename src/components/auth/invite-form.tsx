"use client";
import { useTranslations } from "next-intl";
import { AccountForm } from "@/components/auth/account-form";
import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-errors";
export function InviteForm({ code }: { code: string }) {
  const t = useTranslations("suiteAuth");
  const tr = useTranslations();
  const router = useRouter();
  return (
    <AccountForm
      title={t("invite")}
      hint={t("inviteHint")}
      submitLabel={t("accept")}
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
        const registration = {
          name: values.name,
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
