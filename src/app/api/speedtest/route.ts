import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { page, widget } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { DbLockBusyError } from "@/lib/db-lock";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { appendSpeedResult, measureSpeed } from "@/lib/speedtest";
import { speedSelectionFields, speedSelectionSchema } from "@/lib/speedtest-config";
import { speedResultsOf } from "@/lib/speedtest-history";
import { listSpeedServers } from "@/lib/speedtest-providers";

/**
 * /api/speedtest — the speed widget's measurement and history.
 *
 * POST {widgetId?} — runs one measurement on this server's uplink (takes a few seconds);
 * with a widget id the result is also appended to that widget's stored history.
 * GET  ?widgetId=<id> — the widget's stored history (scheduled runs land here too).
 * Signed-in callers only: a run moves tens of megabytes through the home connection.
 */
async function loadOwnedWidget(widgetId: string, userId: string) {
  const [row] = await db
    .select({ id: widget.id, configJson: widget.configJson })
    .from(widget)
    .innerJoin(page, eq(widget.pageId, page.id))
    .where(and(eq(widget.id, widgetId), eq(page.userId, userId), eq(widget.type, "speedtest")))
    .limit(1);
  return row ?? null;
}

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  if (new URL(request.url).searchParams.get("op") === "servers") {
    try {
      return NextResponse.json({
        servers: (await listSpeedServers()).map(({ id, name, url }) => ({ id, name, url })),
      });
    } catch {
      return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
    }
  }

  const widgetId = new URL(request.url).searchParams.get("widgetId") ?? "";
  if (!widgetId) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }
  const row = await loadOwnedWidget(widgetId, session.user.id);
  if (!row) {
    return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });
  }
  let config: Record<string, unknown> = {};
  try {
    config = JSON.parse(row.configJson || "{}") as Record<string, unknown>;
  } catch {
    config = {};
  }
  const results = speedResultsOf(config);
  return NextResponse.json({ results, lastResult: results[results.length - 1] ?? null });
}

const postSchema = z.object({
  widgetId: z.string().trim().min(1).max(64).optional(),
  ...speedSelectionFields,
});

export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const parsed = postSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  const widgetId = parsed.data.widgetId;
  const owned = widgetId ? await loadOwnedWidget(widgetId, session.user.id) : null;
  if (widgetId && !owned) {
    return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });
  }
  let config: unknown = parsed.data;
  if (owned) {
    try {
      config = JSON.parse(owned.configJson);
    } catch {
      config = null;
    }
  }
  const selection = speedSelectionSchema.safeParse(config);
  if (!selection.success)
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });

  try {
    const result = await measureSpeed(selection.data);
    const results = owned ? await appendSpeedResult(owned.id, result) : undefined;
    return NextResponse.json({ ...result, results });
  } catch (err) {
    if (err instanceof DbLockBusyError)
      return NextResponse.json(await apiErrorBody("SPEEDTEST_BUSY"), {
        status: 429,
        headers: { "retry-after": "15" },
      });
    console.warn({ err: err instanceof Error ? err.message : String(err) }, "speedtest failed");
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}
