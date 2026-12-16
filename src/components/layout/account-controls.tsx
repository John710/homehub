"use client";

/** HomeHub identity, locale and session operations for the shared shell controls. */
import { useLocale, useTranslations } from "next-intl";
import { ProfileMenu } from "@/components/layout/profile-menu";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { usePathname, useRouter } from "@/i18n/navigation";
import { localizedPath } from "@/i18n/paths";
import { rememberLocale } from "@/i18n/remember-locale";
import { routing } from "@/i18n/routing";
import { ISSUES_URL, REPOSITORY_URL } from "@/lib/app-version";
import { defaultHelpGroups, shellLabels } from "@/lib/shell-types";
import { signOutLocalSession } from "@/lib/sign-out";

function useAccountControls(names: Record<string, string> = {}) {
  const locale = useLocale();
  const labels = shellLabels(useTranslations("shell"));
  const pathname = usePathname();
  const router = useRouter();
  async function onLocaleChange(next: string) {
    await rememberLocale(next);
    router.replace(`${pathname}${window.location.search}${window.location.hash}`, { locale: next });
  }
  return {
    locale,
    labels,
    locales: routing.locales.map((code) => ({ code, name: names[code] ?? code })),
    onLocaleChange,
    router,
  };
}
export function HeaderAccount({
  name,
  image,
  names,
}: {
  name: string;
  image?: string | null;
  names?: Record<string, string>;
}) {
  const control = useAccountControls(names);
  return (
    <ProfileMenu
      name={name}
      image={image}
      labels={control.labels}
      locale={control.locale}
      locales={control.locales}
      onLocaleChange={control.onLocaleChange}
      profileHref={localizedPath(control.locale, "/profile")}
      settingsHref={localizedPath(control.locale, "/settings")}
      repositoryHref={REPOSITORY_URL}
      issuesHref={ISSUES_URL}
      documentationHref={`${REPOSITORY_URL}/blob/main/README${control.locale === "ru" ? ".ru" : ""}.md`}
      helpGroups={defaultHelpGroups(control.labels)}
      onSignOut={async () => {
        await signOutLocalSession();
        control.router.replace("/sign-in");
        control.router.refresh();
      }}
    />
  );
}
export function HeaderLocale({ names }: { names?: Record<string, string> }) {
  const control = useAccountControls(names);
  return (
    <LocaleSwitcher
      labels={control.labels}
      locale={control.locale}
      locales={control.locales}
      onLocaleChange={control.onLocaleChange}
    />
  );
}
