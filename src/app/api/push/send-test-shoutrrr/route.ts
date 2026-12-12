import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { user } from "@/db/schema";
import { apiErrorBody, translateServerMessage } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { sendShoutrrr } from "@/lib/shoutrrr";

/** POST /api/push/send-test-shoutrrr — sends a test message to the caller's shoutrrr targets. */
export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const [row] = await db
    .select({ shoutrrrUrl: user.shoutrrrUrl })
    .from(user)
    .where(eq(user.id, session.user.id))
    .limit(1);
  if (!row?.shoutrrrUrl) {
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 503 });
  }

  try {
    await sendShoutrrr(row.shoutrrrUrl, {
      title: await translateServerMessage("notifications.shoutrrrTest"),
      message: await translateServerMessage("notifications.shoutrrrTestBody"),
    });
  } catch {
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
  return NextResponse.json({ success: true });
}
