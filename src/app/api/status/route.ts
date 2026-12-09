import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { getOwnedWidget } from "@/lib/tenant";
import { checkWidget, widgetHistory } from "@/lib/uptime-service";

const bodySchema = z.object({ widgetId: z.string().min(1) });

/**
 * POST /api/status — проверить адреса виджета «Аптайм» и сохранить результат,
 * затем вернуть историю. GET — только история (без новой проверки).
 */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION", issues: parsed.error.issues }, { status: 400 });
  }

  const widget = await getOwnedWidget(session.user.id, parsed.data.widgetId);
  if (!widget) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (widget.type !== "status") return NextResponse.json({ error: "WRONG_TYPE" }, { status: 400 });

  await checkWidget(widget);
  return NextResponse.json({ items: widgetHistory(widget) });
}

/** GET /api/status?widgetId=… — история без проверки. */
export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const widgetId = new URL(request.url).searchParams.get("widgetId") ?? "";
  const widget = await getOwnedWidget(session.user.id, widgetId);
  if (!widget) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  return NextResponse.json({ items: widgetHistory(widget) });
}
