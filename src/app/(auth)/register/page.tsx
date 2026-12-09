import { count } from "drizzle-orm";
import { RegisterForm } from "@/components/auth/register-form";
import { db } from "@/db";
import { user } from "@/db/schema";
import { env } from "@/lib/env";
import { safeNextPath } from "@/lib/redirect";

// REGISTRATION_MODE и число пользователей читаются в рантайме: иначе статический
// пререндер зафиксирует значения из build-окружения (в Docker они не задаются).
export const dynamic = "force-dynamic";

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const [{ value: userCount }] = await db.select({ value: count() }).from(user);
  return (
    <RegisterForm
      mode={env.REGISTRATION_MODE}
      next={safeNextPath(next)}
      bootstrap={userCount === 0}
    />
  );
}
