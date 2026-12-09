import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { SettingsForm } from "@/components/admin/settings-form";
import { auth } from "@/lib/auth";
import { getRegistrationMode } from "@/lib/config";
import { t } from "@/lib/i18n";

export default async function SettingsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  if (session.user.role !== "admin") redirect("/");

  const mode = await getRegistrationMode();

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6">
        <h1 className="font-semibold font-serif text-2xl">{t("settings.title")}</h1>
        <p className="mt-1 text-base-content/60 text-sm">{t("settings.subtitle")}</p>
      </div>
      <SettingsForm initialMode={mode} />
    </div>
  );
}
