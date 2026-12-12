import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { session as sessionTable } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";

/** DELETE /api/profile/sessions/[id] — terminates one of the caller's other sessions. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const { id } = await params;
  const [row] = await db
    .select({ token: sessionTable.token })
    .from(sessionTable)
    .where(and(eq(sessionTable.id, id), eq(sessionTable.userId, session.user.id)))
    .limit(1);
  if (!row) {
    return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });
  }
  if (row.token === session.session.token) {
    // The current session ends through sign-out, not through this list.
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }

  await db
    .delete(sessionTable)
    .where(and(eq(sessionTable.id, id), eq(sessionTable.userId, session.user.id)));
  return NextResponse.json({ success: true });
}
