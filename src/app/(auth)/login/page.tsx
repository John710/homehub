import { LoginForm } from "@/components/auth/login-form";
import { env } from "@/lib/env";
import { safeNextPath } from "@/lib/redirect";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return (
    <LoginForm next={safeNextPath(next)} showRegisterLink={env.REGISTRATION_MODE !== "closed"} />
  );
}
