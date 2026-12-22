import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { getOwnedWidget } from "@/lib/tenant";
import { checkWidget, widgetHistory, widgetIncidents } from "@/lib/uptime-service";

const bodySchema = z.object({ widgetId: z.string().min(1) });

/**
 * POST /api/status — check the addresses of the "Uptime" widget and save the result,
 * then return the history. GET — history only (no new check).
 */
export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION", { issues: parsed.error.issues }), {
      status: 400,
    });
  }

  const widget = await getOwnedWidget(session.user.id, parsed.data.widgetId);
  if (!widget) return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });
  if (widget.type !== "status")
    return NextResponse.json(await apiErrorBody("WRONG_TYPE"), { status: 400 });

  await checkWidget(widget, true);
  return NextResponse.json({ items: await widgetHistory(widget) });
}

/** GET /api/status?widgetId=… — history without a check. */
export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const query = new URL(request.url).searchParams;
  const widgetId = query.get("widgetId") ?? "";
  const widget = await getOwnedWidget(session.user.id, widgetId);
  if (!widget) return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });
  if (widget.type !== "status")
    return NextResponse.json(await apiErrorBody("WRONG_TYPE"), { status: 400 });

  const address = query.get("incidentsFor");
  if (address !== null) {
    const incidents = await widgetIncidents(widget, address);
    if (!incidents) return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });
    return NextResponse.json({ incidents });
  }

  return NextResponse.json({ items: await widgetHistory(widget) });
}
