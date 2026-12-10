import { count } from "drizzle-orm";
import { notFound } from "next/navigation";
import { SetupForm } from "@/components/auth/setup-form";
import { db } from "@/db";
import { user } from "@/db/schema";

// The user count is read at runtime: otherwise the static prerender would fix the value from
// the build environment (in Docker it is not set).
export const dynamic = "force-dynamic";

/**
 * The first-run page. It exists only while there is no user at all: after the first
 * administrator is created, the address answers 404 for good.
 */
export default async function SetupPage() {
  const [{ value: userCount }] = await db.select({ value: count() }).from(user);
  if (userCount > 0) notFound();

  return <SetupForm />;
}
