import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { pushSubscription } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";

const bodySchema = z.object({ endpoint: z.string().trim().max(2000).optional() });

/** POST /api/push/unsubscribe {endpoint} — drops one browser subscription (as in FinApp). */
export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }
  if (parsed.data.endpoint) {
    await db
      .delete(pushSubscription)
      .where(
        and(
          eq(pushSubscription.endpoint, parsed.data.endpoint),
          eq(pushSubscription.userId, session.user.id),
        ),
      );
  }
  return NextResponse.json({ success: true });
}
