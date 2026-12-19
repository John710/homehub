import { headers } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ProfilePage as SharedProfilePage } from "@/components/profile/profile-page";
import { redirect } from "@/i18n/navigation";
import { auth } from "@/lib/auth";

export default async function ProfilePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return redirect({ href: "/sign-in?next=%2Fprofile", locale });
  const t = await getTranslations("suiteProfile");
  return <SharedProfilePage role={t(session.user.role === "admin" ? "roleAdmin" : "roleUser")} />;
}
