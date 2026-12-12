import { and, eq, ne } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { session as sessionTable } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";

/** POST /api/profile/sessions/terminate-others — ends every other session of the caller. */
export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  await db
    .delete(sessionTable)
    .where(
      and(eq(sessionTable.userId, session.user.id), ne(sessionTable.token, session.session.token)),
    );
  return NextResponse.json({ success: true });
}
