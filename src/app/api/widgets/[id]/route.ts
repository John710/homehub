import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { updateReturning } from "@/db/helpers";
import { widget } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { withDbLock } from "@/lib/db-lock";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { getOwnedWidget, ownsConfigConnections, safeJson, toWidgetData } from "@/lib/tenant";
import { isWidgetType, validateWidgetConfig, widgetUpdateSchema } from "@/lib/widgets";

type RouteContext = { params: Promise<{ id: string }> };

/** PATCH /api/widgets/:id — update config and/or layout. */
export async function PATCH(request: Request, { params }: RouteContext) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const { id } = await params;
  return withDbLock(`widget-config:${id}`, async () => {
    const row = await getOwnedWidget(session.user.id, id);
    if (!row) return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });

    const parsed = widgetUpdateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(await apiErrorBody("VALIDATION", { issues: parsed.error.issues }), {
        status: 400,
      });
    }

    const patch: Partial<typeof widget.$inferInsert> = { updatedAt: new Date() };
    if (parsed.data.config !== undefined) {
      if (!isWidgetType(row.type)) {
        return NextResponse.json(await apiErrorBody("UNKNOWN_TYPE"), { status: 400 });
      }
      const config = validateWidgetConfig(row.type, parsed.data.config);
      if (!config.ok) {
        return NextResponse.json(await apiErrorBody("VALIDATION", { issues: config.issues }), {
          status: 400,
        });
      }
      if (!(await ownsConfigConnections(session.user.id, config.config)))
        return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
      if (row.type === "speedtest") {
        const stored = safeJson(row.configJson);
        if (stored.results !== undefined) config.config.results = stored.results;
        if (stored.lastResult !== undefined) config.config.lastResult = stored.lastResult;
      }
      patch.configJson = JSON.stringify(config.config);
    }
    if (parsed.data.layout) {
      const l = parsed.data.layout;
      if (l.x !== undefined) patch.layoutX = l.x;
      if (l.y !== undefined) patch.layoutY = l.y;
      if (l.w !== undefined) patch.layoutW = l.w;
      if (l.h !== undefined) patch.layoutH = l.h;
    }

    const updated = await updateReturning(widget, widget.id, id, patch);
    if (!updated) return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });

    return NextResponse.json({ widget: toWidgetData(updated) });
  });
}

/** DELETE /api/widgets/:id — delete a widget. */
export async function DELETE(request: Request, { params }: RouteContext) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const { id } = await params;
  const row = await getOwnedWidget(session.user.id, id);
  if (!row) return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });

  await db.delete(widget).where(and(eq(widget.id, id), eq(widget.pageId, row.pageId)));
  return NextResponse.json({ ok: true });
}
