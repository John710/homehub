import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { deliveryStore } from "@/lib/profile-delivery";

/** POST /api/push/delete-vapid — removes the VAPID keys and every subscription (as in FinApp). */
export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  await deliveryStore.setVapid(session.user.id, null);
  return NextResponse.json({ success: true });
}
