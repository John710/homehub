import { randomUUID } from "node:crypto";
import { and, count, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { statusSample, widget } from "@/db/schema";
import { httpRequest } from "@/lib/http";
import { safeJson } from "@/lib/tenant";
import {
  classifyStatus,
  isUptimeMethod,
  parseUptimeItems,
  type UptimeHistoryItem,
  uptimePercent,
} from "@/lib/uptime";

type WidgetRow = typeof widget.$inferSelect;

/** At most one write per this interval per address: dedup between the widget and the scheduler. */
export const MIN_SAMPLE_INTERVAL_MS = 45_000;
/** How many latest checks we return for the bar. */
const BAR_SAMPLES = 60;

function expectOf(config: Record<string, unknown>): number | undefined {
  return typeof config.expectStatus === "number" ? config.expectStatus : undefined;
}

/** Checks the widget's addresses and stores the results in the DB. */
export async function checkWidget(row: WidgetRow): Promise<void> {
  const config = safeJson(row.configJson);
  const items = parseUptimeItems(config);
  if (items.length === 0) return;
  const method = isUptimeMethod(config.method) ? config.method : "GET";
  const expect = expectOf(config);

  for (const item of items) {
    const last = db
      .select({ at: statusSample.checkedAt })
      .from(statusSample)
      .where(and(eq(statusSample.widgetId, row.id), eq(statusSample.url, item.url)))
      .orderBy(desc(statusSample.checkedAt))
      .limit(1)
      .get();
    if (last && Date.now() - last.at.getTime() < MIN_SAMPLE_INTERVAL_MS) continue;

    const started = Date.now();
    let status: number | null = null;
    try {
      const res = await httpRequest(item.url, { method, timeoutMs: 8000, discardBody: true });
      status = res.status;
    } catch {
      status = null;
    }
    // "Available" for the percent means everything except an explicit failure (down): warn counts as alive.
    const state = classifyStatus(status, expect);

    db.insert(statusSample)
      .values({
        id: randomUUID(),
        widgetId: row.id,
        url: item.url,
        ok: state !== "down",
        statusCode: status,
        latencyMs: Date.now() - started,
        checkedAt: new Date(),
      })
      .run();
  }
}

/** History by the widget's addresses: the bar of latest checks and availability over all time. */
export function widgetHistory(row: WidgetRow): UptimeHistoryItem[] {
  const config = safeJson(row.configJson);
  const items = parseUptimeItems(config);
  const expect = expectOf(config);
  return items.map((item) => {
    const where = and(eq(statusSample.widgetId, row.id), eq(statusSample.url, item.url));
    const recent = db
      .select({
        ok: statusSample.ok,
        statusCode: statusSample.statusCode,
        at: statusSample.checkedAt,
      })
      .from(statusSample)
      .where(where)
      .orderBy(desc(statusSample.checkedAt))
      .limit(BAR_SAMPLES)
      .all();
    const total = db.select({ n: count() }).from(statusSample).where(where).get()?.n ?? 0;
    const up =
      db
        .select({ n: count() })
        .from(statusSample)
        .where(and(where, eq(statusSample.ok, true)))
        .get()?.n ?? 0;
    return {
      url: item.url,
      label: item.label,
      percent: uptimePercent(total, up),
      total,
      up,
      samples: recent.reverse().map((r) => ({
        ok: r.ok,
        state: classifyStatus(r.statusCode, expect),
        status: r.statusCode,
        at: r.at.getTime(),
      })),
    };
  });
}

/** One check of all "Uptime" widgets (for the background scheduler). */
export async function runAllChecks(): Promise<void> {
  const rows = db.select().from(widget).where(eq(widget.type, "status")).all();
  for (const row of rows) {
    try {
      await checkWidget(row);
    } catch {
      // one failing widget must not bring down the rest
    }
  }
}
