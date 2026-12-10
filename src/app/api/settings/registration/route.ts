import { NextResponse } from "next/server";
import { z } from "zod";
import { getRegistrationMode, setRegistrationMode } from "@/lib/config";
import { getSession, isAdmin } from "@/lib/guard";

const schema = z.object({ mode: z.enum(["open", "invite", "closed"]) });

/** GET /api/settings/registration — current registration mode (admin). */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if (!isAdmin(session)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  return NextResponse.json({ mode: await getRegistrationMode() });
}

/** PUT /api/settings/registration — change the registration mode (admin). */
export async function PUT(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if (!isAdmin(session)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION", issues: parsed.error.issues }, { status: 400 });
  }
  await setRegistrationMode(parsed.data.mode);
  return NextResponse.json({ mode: parsed.data.mode });
}
