import { randomUUID } from "node:crypto";
import { and, count, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { page, statusSample, widget } from "@/db/schema";
import { withDbLock } from "@/lib/db-lock";
import { httpRequest } from "@/lib/http";
import { notifyUser } from "@/lib/notify";
import { SLOW_LATENCY_MS } from "@/lib/notify-rules";
import { checkStatusCert, notifyStatusSlow, notifyStatusUp } from "@/lib/notify-sources";
import { safeJson } from "@/lib/tenant";
import { certDaysLeft } from "@/lib/tls-certificate";
import {
  classifyStatus,
  isUptimeMethod,
  parseUptimeItems,
  UPTIME_HISTORY_SLOTS,
  UPTIME_WINDOWS,
  type UptimeHistoryItem,
  uptimePercent,
} from "@/lib/uptime";

type WidgetRow = typeof widget.$inferSelect;

/** At most one write per this interval per address: dedup between the widget and the scheduler. */
export const MIN_SAMPLE_INTERVAL_MS = 45_000;
const DAY_MS = 86_400_000;

function expectOf(config: Record<string, unknown>): number | undefined {
  return typeof config.expectStatus === "number" ? config.expectStatus : undefined;
}

/** Checks the widget's addresses and stores the results in the DB. */
export function checkWidget(row: WidgetRow): Promise<void> {
  return withDbLock(`uptime-check:${row.id}`, () => checkWidgetLocked(row));
}

async function checkWidgetLocked(row: WidgetRow): Promise<void> {
  const config = safeJson(row.configJson);
  if (config.mode && config.mode !== "checks") return;
  const items = parseUptimeItems(config);
  if (items.length === 0) return;
  const method = isUptimeMethod(config.method) ? config.method : "GET";
  const expect = expectOf(config);

  for (const [index, item] of items.entries()) {
    const [last] = await db
      .select({
        at: statusSample.checkedAt,
        ok: statusSample.ok,
        latencyMs: statusSample.latencyMs,
      })
      .from(statusSample)
      .where(and(eq(statusSample.widgetId, row.id), eq(statusSample.url, item.url)))
      .orderBy(desc(statusSample.checkedAt))
      .limit(1);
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
    const latencyMs = Date.now() - started;

    await db.insert(statusSample).values({
      id: randomUUID(),
      widgetId: row.id,
      url: item.url,
      ok: state !== "down",
      statusCode: status,
      latencyMs,
      checkedAt: new Date(),
    });

    // Going down rings once (as in FinApp): only on the transition, not on every failed check.
    if (state === "down" && last && last.ok) {
      const [pageRow] = await db
        .select({ slug: page.slug, userId: page.userId })
        .from(page)
        .where(eq(page.id, row.pageId))
        .limit(1);
      if (pageRow) {
        await notifyUser(pageRow.userId, {
          type: "status_down",
          titleKey: "notifications.items.statusDown",
          bodyKey: "notifications.items.statusDownBody",
          params: { label: item.label || item.url },
          href: `/p/${pageRow.slug}#w_${row.id}`,
          dedupeKey: `status:${row.id}:${item.url}`,
          channels: ["bell", "push", "shoutrrr"],
        });
      }
    }

    // Recovery, sustained slowness and a dying certificate ring from the same poll.
    const backUp = state !== "down" && last !== undefined && !last.ok;
    const slowed =
      latencyMs >= SLOW_LATENCY_MS &&
      last !== undefined &&
      last.latencyMs !== null &&
      last.latencyMs < SLOW_LATENCY_MS;
    const certDays = await certDaysLeft(item.url);
    if (backUp || slowed || certDays !== null) {
      const [pageRow] = await db
        .select({ slug: page.slug, userId: page.userId })
        .from(page)
        .where(eq(page.id, row.pageId))
        .limit(1);
      if (pageRow) {
        const label = item.label || item.url;
        const href = `/p/${pageRow.slug}#w_${row.id}`;
        if (backUp) {
          await notifyStatusUp({
            userId: pageRow.userId,
            widgetId: row.id,
            url: item.url,
            label,
            href,
          });
        }
        if (slowed) {
          await notifyStatusSlow({
            userId: pageRow.userId,
            widgetId: row.id,
            url: item.url,
            label,
            href,
            latencyMs,
          });
        }
        if (certDays !== null) {
          await checkStatusCert({
            userId: pageRow.userId,
            widgetId: row.id,
            index,
            url: item.url,
            label,
            href,
            days: certDays,
          });
        }
      }
    }
  }
}

/** History by the widget's addresses: the bar of latest checks and availability over all time. */
export async function widgetHistory(row: WidgetRow): Promise<UptimeHistoryItem[]> {
  const config = safeJson(row.configJson);
  if (config.mode === "service" || config.mode === "response") return [];
  const items = parseUptimeItems(config);
  const expect = expectOf(config);
  const out: UptimeHistoryItem[] = [];
  const now = Date.now();
  const online = eq(statusSample.ok, true);
  const since = (days: number) => gte(statusSample.checkedAt, new Date(now - days * DAY_MS));
  const day = since(UPTIME_WINDOWS.day);
  const week = since(UPTIME_WINDOWS.week);
  const month = since(UPTIME_WINDOWS.month);
  for (const item of items) {
    const where = and(eq(statusSample.widgetId, row.id), eq(statusSample.url, item.url));
    const recent = await db
      .select({
        ok: statusSample.ok,
        statusCode: statusSample.statusCode,
        latencyMs: statusSample.latencyMs,
        at: statusSample.checkedAt,
      })
      .from(statusSample)
      .where(where)
      .orderBy(desc(statusSample.checkedAt))
      .limit(UPTIME_HISTORY_SLOTS);
    const [counts] = await db
      .select({
        total: count(),
        up: count(sql`case when ${online} then 1 end`),
        dayTotal: count(sql`case when ${day} then 1 end`),
        dayUp: count(sql`case when ${and(day, online)} then 1 end`),
        weekTotal: count(sql`case when ${week} then 1 end`),
        weekUp: count(sql`case when ${and(week, online)} then 1 end`),
        monthTotal: count(sql`case when ${month} then 1 end`),
        monthUp: count(sql`case when ${and(month, online)} then 1 end`),
      })
      .from(statusSample)
      .where(where);
    const total = counts?.total ?? 0;
    const up = counts?.up ?? 0;
    out.push({
      url: item.url,
      label: item.label,
      percent: uptimePercent(total, up),
      total,
      up,
      windows: {
        day: { total: counts?.dayTotal ?? 0, up: counts?.dayUp ?? 0 },
        week: { total: counts?.weekTotal ?? 0, up: counts?.weekUp ?? 0 },
        month: { total: counts?.monthTotal ?? 0, up: counts?.monthUp ?? 0 },
      },
      certDaysLeft: await certDaysLeft(item.url),
      samples: recent.reverse().map((r) => ({
        ok: r.ok,
        state: classifyStatus(r.statusCode, expect),
        status: r.statusCode,
        latencyMs: r.latencyMs ?? null,
        at: r.at.getTime(),
      })),
    });
  }
  return out;
}

/** One check of all "Uptime" widgets (for the background scheduler). */
export async function runAllChecks(): Promise<void> {
  const rows = await db.select().from(widget).where(eq(widget.type, "status"));
  for (const row of rows) {
    try {
      await checkWidget(row);
    } catch {
      // one failing widget must not bring down the rest
    }
  }
}
