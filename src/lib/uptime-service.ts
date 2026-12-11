import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { connect as tlsConnect } from "node:tls";
import { and, count, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { page, statusSample, widget } from "@/db/schema";
import { httpRequest } from "@/lib/http";
import { notifyUser } from "@/lib/notify";
import { SLOW_LATENCY_MS } from "@/lib/notify-rules";
import { checkStatusCert, notifyStatusSlow, notifyStatusUp } from "@/lib/notify-sources";
import { assertAddressAllowed } from "@/lib/ssrf";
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

/** Certificate lifetimes change daily, not per poll: one lookup per host per hour is plenty. */
const CERT_CACHE_MS = 3_600_000;
const certCache = new Map<string, { days: number | null; at: number }>();

/**
 * Days left on the TLS certificate of an https address, or null. The host is resolved and every
 * address checked against the SSRF rules first, exactly as the HTTP check itself is guarded;
 * the certificate is only read (expiry), never trusted for a request.
 */
async function certDaysLeft(rawUrl: string): Promise<number | null> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname;
  const cached = certCache.get(host);
  if (cached && Date.now() - cached.at < CERT_CACHE_MS) return cached.days;

  let days: number | null = null;
  try {
    const records = await lookup(host, { all: true });
    for (const record of records) assertAddressAllowed(record.address, host);
    const port = url.port ? Number(url.port) : 443;
    days = await new Promise<number | null>((resolve) => {
      const socket = tlsConnect(
        { host, port, servername: host, rejectUnauthorized: false, timeout: 5000 },
        () => {
          const expiry = Date.parse(socket.getPeerCertificate().valid_to ?? "");
          socket.end();
          resolve(Number.isFinite(expiry) ? Math.ceil((expiry - Date.now()) / 86_400_000) : null);
        },
      );
      socket.on("error", () => resolve(null));
      socket.on("timeout", () => {
        socket.destroy();
        resolve(null);
      });
    });
  } catch {
    days = null;
  }
  certCache.set(host, { days, at: Date.now() });
  return days;
}

/** Checks the widget's addresses and stores the results in the DB. */
export async function checkWidget(row: WidgetRow): Promise<void> {
  const config = safeJson(row.configJson);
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
  const items = parseUptimeItems(config);
  const expect = expectOf(config);
  const out: UptimeHistoryItem[] = [];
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
      .limit(BAR_SAMPLES);
    const [totalRow] = await db.select({ n: count() }).from(statusSample).where(where).limit(1);
    const total = totalRow?.n ?? 0;
    const [upRow] = await db
      .select({ n: count() })
      .from(statusSample)
      .where(and(where, eq(statusSample.ok, true)))
      .limit(1);
    const up = upRow?.n ?? 0;
    out.push({
      url: item.url,
      label: item.label,
      percent: uptimePercent(total, up),
      total,
      up,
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
