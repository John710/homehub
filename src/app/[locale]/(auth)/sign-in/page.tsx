import { count } from "drizzle-orm";
import { SignInForm } from "@/components/auth/sign-in-form";
import { db } from "@/db";
import { user } from "@/db/schema";
import { redirect } from "@/i18n/navigation";
import { oidcEnabled, oidcProviderName } from "@/lib/env";
import { safeNextPath } from "@/lib/safe-next";

// The user count is read at runtime: otherwise the static prerender would fix the value from
// the build environment (in Docker it is not set).
export const dynamic = "force-dynamic";

export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { locale } = await params;
  const { next, error } = await searchParams;

  // Like familee, there is no public registration: on a fresh install the first administrator is
  // sent straight to the setup form, and everybody else joins through an invite link.
  const [{ value: userCount }] = await db.select({ value: count() }).from(user);
  if (userCount === 0) redirect({ href: "/setup", locale });

  return (
    <SignInForm
      next={safeNextPath(next)}
      oidcProviderName={oidcEnabled ? oidcProviderName : undefined}
      oidcFailed={Boolean(error)}
    />
  );
}
