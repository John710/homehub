import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { insertReturning } from "@/db/helpers";
import { widget } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { getOwnedPage, ownsConfigConnections, toWidgetData } from "@/lib/tenant";
import { validateWidgetConfig, widgetCreateSchema } from "@/lib/widgets";

type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/pages/:id/widgets — the page's widgets. */
export async function GET(_request: Request, { params }: RouteContext) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const { id } = await params;
  if (!(await getOwnedPage(session.user.id, id))) {
    return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });
  }

  const rows = await db
    .select()
    .from(widget)
    .where(eq(widget.pageId, id))
    .orderBy(asc(widget.layoutY), asc(widget.layoutX));

  return NextResponse.json({ widgets: rows.map(toWidgetData) });
}

/** POST /api/pages/:id/widgets — create a widget. */
export async function POST(request: Request, { params }: RouteContext) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const { id } = await params;
  if (!(await getOwnedPage(session.user.id, id))) {
    return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });
  }

  const parsed = widgetCreateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION", { issues: parsed.error.issues }), {
      status: 400,
    });
  }

  const config = validateWidgetConfig(parsed.data.type, parsed.data.config);
  if (!config.ok) {
    return NextResponse.json(await apiErrorBody("VALIDATION", { issues: config.issues }), {
      status: 400,
    });
  }

  if (!(await ownsConfigConnections(session.user.id, config.config)))
    return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });

  const existing = await db
    .select({ y: widget.layoutY, h: widget.layoutH })
    .from(widget)
    .where(eq(widget.pageId, id));
  const bottom = existing.reduce((max, r) => Math.max(max, r.y + r.h), 0);

  const now = new Date();
  const created = await insertReturning(
    widget,
    {
      id: randomUUID(),
      pageId: id,
      type: parsed.data.type,
      configJson: JSON.stringify(config.config),
      layoutX: parsed.data.layout?.x ?? 0,
      layoutY: parsed.data.layout?.y ?? bottom,
      layoutW: parsed.data.layout?.w ?? 3,
      layoutH: parsed.data.layout?.h ?? 2,
      createdAt: now,
      updatedAt: now,
    },
    widget.id,
  );

  return NextResponse.json({ widget: toWidgetData(created) }, { status: 201 });
}
