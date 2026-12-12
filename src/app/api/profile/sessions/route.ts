import { and, desc, eq, gt } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { session as sessionTable } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";

/**
 * GET /api/profile/sessions — the caller's active sessions, newest first.
 * The session tokens themselves never leave the server; the current one is only flagged.
 */
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const rows = await db
    .select({
      id: sessionTable.id,
      token: sessionTable.token,
      createdAt: sessionTable.createdAt,
      expiresAt: sessionTable.expiresAt,
    })
    .from(sessionTable)
    .where(and(eq(sessionTable.userId, session.user.id), gt(sessionTable.expiresAt, new Date())))
    .orderBy(desc(sessionTable.createdAt));

  return NextResponse.json({
    sessions: rows.map((row) => ({
      id: row.id,
      createdAt: row.createdAt.getTime(),
      expiresAt: row.expiresAt.getTime(),
      isCurrent: row.token === session.session.token,
    })),
  });
}
