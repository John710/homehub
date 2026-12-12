import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { notifyUser } from "@/lib/notify";

/** POST /api/push/send-test-bell — drops a test entry into the caller's bell (as in FinApp). */
export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  await notifyUser(session.user.id, {
    type: "test",
    titleKey: "notifications.items.testBell",
    bodyKey: "notifications.items.testBellBody",
    href: "/",
    channels: ["bell"],
  });
  return NextResponse.json({ success: true });
}
