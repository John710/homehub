import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

export default async function NotFound() {
  const t = await getTranslations("notFound");
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="font-semibold font-serif text-3xl">404</h1>
      <p className="text-base-content/60">{t("message")}</p>
      <Link href="/" className="btn btn-primary btn-sm">
        {t("home")}
      </Link>
    </div>
  );
}
