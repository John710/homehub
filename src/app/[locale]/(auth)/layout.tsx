import { LocaleSwitcher } from "@/components/locale-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { localeNames } from "@/i18n/locale-names";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const names = await localeNames();
  return (
    <div className="relative flex min-h-dvh items-center justify-center p-6">
      <div className="absolute top-4 right-4 flex items-center gap-1">
        <LocaleSwitcher names={names} />
        <ThemeToggle />
      </div>
      <div className="card w-full max-w-sm border border-base-300 bg-base-100 shadow-sm">
        <div className="card-body">{children}</div>
      </div>
    </div>
  );
}
