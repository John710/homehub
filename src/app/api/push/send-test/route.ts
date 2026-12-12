import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { user } from "@/db/schema";
import { apiErrorBody, translateServerMessage } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { sendPushToAll } from "@/lib/push";

/** POST /api/push/send-test — sends a test push to the caller's devices (as in FinApp). */
export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const [row] = await db
    .select({ publicKey: user.vapidPublicKey, privateKey: user.vapidPrivateKey })
    .from(user)
    .where(eq(user.id, session.user.id))
    .limit(1);
  if (!row?.publicKey || !row?.privateKey) {
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 503 });
  }

  const payload = JSON.stringify({
    title: await translateServerMessage("notifications.pushTest"),
    body: await translateServerMessage("notifications.pushTestBody"),
    tag: "test",
    data: { url: "/" },
  });
  const result = await sendPushToAll(session.user.id, payload);
  return NextResponse.json({ sent: result.sent, failed: result.failed });
}
