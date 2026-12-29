import { randomBytes, randomUUID } from "node:crypto";
import { desc } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { deleteReturning, insertReturning } from "@/db/helpers";
import { invite } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { normalizeAccountEmail } from "@/lib/account-login";
import { getSession, isAdmin } from "@/lib/guard";
import { toInviteSummary } from "@/lib/invites";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";

const createSchema = z.object({
  email: z
    .string()
    .transform((value) => normalizeAccountEmail(value) ?? "")
    .pipe(z.string().min(1)),
  role: z.enum(["user", "admin"]).default("user"),
  expiresInDays: z.number().int().min(0).max(3650).optional(),
});

/** GET /api/invites — list of invites (admin). */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });
  if (!isAdmin(session)) return NextResponse.json(await apiErrorBody("FORBIDDEN"), { status: 403 });

  const rows = await db.select().from(invite).orderBy(desc(invite.createdAt));
  return NextResponse.json({ invites: rows.map(toInviteSummary) });
}

/** POST /api/invites — create an invite (admin). */
export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await getSession();
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });
  if (!isAdmin(session)) return NextResponse.json(await apiErrorBody("FORBIDDEN"), { status: 403 });

  const parsed = createSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION", { issues: parsed.error.issues }), {
      status: 400,
    });
  }

  const days = parsed.data.expiresInDays ?? 0;
  const expiresAt = days > 0 ? new Date(Date.now() + days * 86_400_000) : null;

  const created = await insertReturning(
    invite,
    {
      id: randomUUID(),
      code: randomBytes(16).toString("base64url"),
      email: parsed.data.email,
      createdBy: session.user.id,
      role: parsed.data.role,
      expiresAt,
      createdAt: new Date(),
    },
    invite.id,
  );

  return NextResponse.json({ invite: toInviteSummary(created) }, { status: 201 });
}

/** DELETE /api/invites?id=... — delete an invite (admin). */
export async function DELETE(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await getSession();
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });
  if (!isAdmin(session)) return NextResponse.json(await apiErrorBody("FORBIDDEN"), { status: 403 });

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });

  const deleted = await deleteReturning(invite, invite.id, id);
  if (!deleted) return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });
  return NextResponse.json({ ok: true });
}
