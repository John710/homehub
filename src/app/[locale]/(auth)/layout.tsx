import { getTranslations } from "next-intl/server";
import { HeaderLocale } from "@/components/layout/account-controls";
import { SiteFooter } from "@/components/layout/site-footer";
import { ThemeToggle } from "@/components/theme-toggle";
import { localeNames } from "@/i18n/locale-names";
import { shellLabels } from "@/lib/shell-types";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const names = await localeNames();
  const t = await getTranslations();
  const labels = shellLabels(await getTranslations("shell"));
  return (
    <div className="flex min-h-dvh flex-col">
      <div className="relative flex flex-1 items-center justify-center p-6">
        <div className="absolute top-4 right-4 flex items-center gap-1">
          <HeaderLocale names={names} />
          <ThemeToggle labels={labels} />
        </div>
        <div className="card w-full max-w-sm border border-base-300 bg-base-100 shadow-sm">
          <div className="card-body">{children}</div>
        </div>
      </div>
      <SiteFooter name={t("app.name")} labels={labels} />
    </div>
  );
}
