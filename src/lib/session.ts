import { headers } from "next/headers";
import { auth } from "@/lib/auth";

/** The session's current user (as lib/session.ts in familee). */
export async function getCurrentUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user ?? null;
}
