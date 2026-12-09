import { headers } from "next/headers";
import { auth } from "@/lib/auth";

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

export function isAdmin(session: { user: { role?: string | null } } | null): boolean {
  return session?.user.role === "admin";
}
