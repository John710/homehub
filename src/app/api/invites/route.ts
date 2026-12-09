import { randomBytes, randomUUID } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { invite } from "@/db/schema";
import { getSession, isAdmin } from "@/lib/guard";
import { toInviteSummary } from "@/lib/invites";

const createSchema = z.object({
  role: z.enum(["user", "admin"]).default("user"),
  expiresInDays: z.number().int().min(0).max(3650).optional(),
});

/** GET /api/invites — список приглашений (админ). */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if (!isAdmin(session)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

  const rows = await db.select().from(invite).orderBy(desc(invite.createdAt));
  return NextResponse.json({ invites: rows.map(toInviteSummary) });
}

/** POST /api/invites — создать приглашение (админ). */
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if (!isAdmin(session)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

  const parsed = createSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION", issues: parsed.error.issues }, { status: 400 });
  }

  const days = parsed.data.expiresInDays ?? 0;
  const expiresAt = days > 0 ? new Date(Date.now() + days * 86_400_000) : null;

  const [created] = await db
    .insert(invite)
    .values({
      id: randomUUID(),
      code: randomBytes(16).toString("base64url"),
      createdBy: session.user.id,
      role: parsed.data.role,
      expiresAt,
      createdAt: new Date(),
    })
    .returning();

  return NextResponse.json({ invite: toInviteSummary(created) }, { status: 201 });
}

/** DELETE /api/invites?id=... — удалить приглашение (админ). */
export async function DELETE(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if (!isAdmin(session)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "VALIDATION" }, { status: 400 });

  const [deleted] = await db.delete(invite).where(eq(invite.id, id)).returning({ id: invite.id });
  if (!deleted) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
