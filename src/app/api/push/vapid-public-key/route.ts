import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { user } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";

/** GET /api/push/vapid-public-key — the caller's configured public key, if any (as in FinApp). */
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const [row] = await db
    .select({ publicKey: user.vapidPublicKey })
    .from(user)
    .where(eq(user.id, session.user.id))
    .limit(1);
  return NextResponse.json({ publicKey: row?.publicKey || null });
}
