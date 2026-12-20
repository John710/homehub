/**
 * HomeHub — the background notification watchers.
 *
 * One tick runs every source that has no poll of its own yet: Home Assistant entities,
 * containers stopping, FinApp budgets/debts, Familee birthdays, Proxmox, OpenWrt DHCP,
 * account security, and a new HomeHub release. The status/widget services ring their own
 * sources where they already poll (uptime-service, host-metrics, image-updates).
 *
 * Every source follows the same discipline: ring on the transition (or the rising edge of
 * a level), stay quiet while the condition holds, and re-arm when it clears. The memory
 * lives in notification_state (lib/notify-state.ts) so a restart does not re-ring or lose
 * the edge; the pure thresholds live in lib/notify-rules.ts. A source that cannot be read
 * (service down, shape changed) is skipped silently — the next tick retries.
 */

import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { type integrationConnection, page, user, widget } from "@/db/schema";
import { APP_VERSION, isNewer } from "@/lib/app-version";
import type { HostMetrics } from "@/lib/host-metrics";
import { type NewNotification, notifyUser } from "@/lib/notify";
import { createInfrastructureWatchers } from "@/lib/notify-infrastructure";
import { createIntegrationWatchers } from "@/lib/notify-integrations";
import {
  type CertStage,
  certStage,
  certStageWorsened,
  DISK_ALERT_PERCENT,
  HOST_DOWN_AFTER_FAILURES,
  latchStep,
} from "@/lib/notify-rules";
import { createSecurityWatchers } from "@/lib/notify-security";
import { getNotifyState, setNotifyState } from "@/lib/notify-state";
import { fetchLatestReleaseVersion } from "@/lib/release-check";
import type { DiskUsage } from "@/lib/system-metrics";
import { safeJson } from "@/lib/tenant";

type ConnectionRow = typeof integrationConnection.$inferSelect;

/** Every real source delivers to all three channels (bell + web-push + shoutrrr). */
const ALL_CHANNELS: NewNotification["channels"] = ["bell", "push", "shoutrrr"];

const { watchNewUsers, watchNewLogins, watchPasswordChanges, watchTwoFactor } =
  createSecurityWatchers(notifyAdmins);
const {
  watchContainers,
  watchHomeAssistant,
  watchProxmox,
  watchOpenwrt,
  watchOpenwrtDown,
  watch3xui,
} = createInfrastructureWatchers({ due, hostLabel, widgetHref, guard });
const { watchFinapp, watchFamilee } = createIntegrationWatchers({
  due,
  widgetHref,
  guard,
});

export { watchFamilee };

// ── Shared helpers ─────────────────────────────────────────────────────────────────────────────

/** The host part of a connection's base URL — connections carry no display name. */
function hostLabel(conn: ConnectionRow): string {
  try {
    return new URL(conn.baseUrl).host;
  } catch {
    return conn.providerId;
  }
}

/** The administrators — the audience of instance-wide events (a new user, a new release). */
async function adminIds(): Promise<string[]> {
  const rows = await db.select({ id: user.id }).from(user).where(eq(user.role, "admin"));
  return rows.map((row) => row.id);
}

/** Raises one notification for every administrator, best-effort per recipient. */
async function notifyAdmins(input: NewNotification): Promise<void> {
  for (const id of await adminIds()) {
    await notifyUser(id, input);
  }
}

/** True (and re-stamps) when this watcher's throttle window has passed. */
async function due(key: string, intervalMs: number): Promise<boolean> {
  const state = await getNotifyState<{ at?: number }>(key);
  const now = Date.now();
  if (state?.at && now - state.at < intervalMs) return false;
  await setNotifyState(key, { at: now });
  return true;
}

/**
 * A deep link to the first widget of `types` (optionally matching its config) on the user's
 * pages — where a notification about that thing can be opened. Null when there is none.
 */
async function widgetHref(
  userId: string,
  types: string[],
  match?: (config: Record<string, unknown>) => boolean,
): Promise<string | null> {
  const rows = await db
    .select({ widget, slug: page.slug })
    .from(widget)
    .innerJoin(page, eq(widget.pageId, page.id))
    .where(and(eq(page.userId, userId), inArray(widget.type, types)));
  for (const row of rows) {
    if (!match || match(safeJson(row.widget.configJson))) {
      return `/p/${row.slug}#w_${row.widget.id}`;
    }
  }
  return rows[0] ? `/p/${rows[0].slug}#w_${rows[0].widget.id}` : null;
}

/** Runs one watcher, swallowing its failure so the others (and the tick) carry on. */
async function guard(run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch {
    // A source that cannot be read right now is retried on the next tick.
  }
}

// ── Hosts: agent down and disks full (called from the metrics samplers) ─────────────────────

/** Disks of one host over the alert percent, latched per mount. */
async function checkDisks(
  scope: string,
  host: string,
  disks: DiskUsage[],
  notify: (input: NewNotification) => Promise<unknown>,
): Promise<void> {
  for (const disk of disks) {
    const key = `disk:${scope}:${disk.mount}`;
    const prev = await getNotifyState<{ alerted?: boolean }>(key);
    const step = latchStep(prev?.alerted ?? false, disk.percent >= DISK_ALERT_PERCENT);
    if (step.fire) {
      await notify({
        type: "disk_full",
        titleKey: "notifications.items.diskFull",
        bodyKey: "notifications.items.diskFullBody",
        params: { host, mount: disk.mount, percent: Math.round(disk.percent) },
        dedupeKey: key,
        channels: ALL_CHANNELS,
      });
    }
    if (prev?.alerted !== step.alerted) await setNotifyState(key, { alerted: step.alerted });
  }
}

/**
 * One agent poll result: metrics present (the host is alive — check its disks, forget the
 * failures) or null (the poll failed — count it, and ring once it is really gone).
 */
export async function checkAgentHost(
  conn: ConnectionRow,
  metrics: HostMetrics | null,
): Promise<void> {
  const key = `host:${conn.id}`;
  if (metrics) {
    await setNotifyState(key, { failures: 0, alerted: false });
    await checkDisks(conn.id, hostLabel(conn), metrics.disks, (input) =>
      notifyUser(conn.userId, input),
    );
    return;
  }
  const prev = await getNotifyState<{ failures?: number; alerted?: boolean }>(key);
  const failures = (prev?.failures ?? 0) + 1;
  const alerted = prev?.alerted ?? false;
  if (!alerted && failures >= HOST_DOWN_AFTER_FAILURES) {
    await notifyUser(conn.userId, {
      type: "host_down",
      titleKey: "notifications.items.hostDown",
      bodyKey: "notifications.items.hostDownBody",
      params: { host: hostLabel(conn) },
      dedupeKey: key,
      channels: ALL_CHANNELS,
    });
    await setNotifyState(key, { failures, alerted: true });
  } else if (prev?.failures !== failures || prev?.alerted !== alerted) {
    await setNotifyState(key, { failures, alerted });
  }
}

/** The local host's disks (its owner is the panel, so the administrators ring). */
export async function checkLocalDisks(disks: DiskUsage[]): Promise<void> {
  await checkDisks("", "HomeHub", disks, notifyAdmins);
}

// ── Status widgets: recovery, slowness, certificates (called from uptime-service) ───────────

/** A status check that just came back from down. */
export async function notifyStatusUp(input: {
  userId: string;
  widgetId: string;
  url: string;
  label: string;
  href: string;
}): Promise<void> {
  await notifyUser(input.userId, {
    type: "status_up",
    titleKey: "notifications.items.statusUp",
    bodyKey: "notifications.items.statusUpBody",
    params: { label: input.label },
    href: input.href,
    dedupeKey: `status-up:${input.widgetId}:${input.url}`,
    channels: ALL_CHANNELS,
  });
}

/** A status check whose latency just crossed into the degraded zone. */
export async function notifyStatusSlow(input: {
  userId: string;
  widgetId: string;
  url: string;
  label: string;
  href: string;
  latencyMs: number;
}): Promise<void> {
  await notifyUser(input.userId, {
    type: "status_slow",
    titleKey: "notifications.items.statusSlow",
    bodyKey: "notifications.items.statusSlowBody",
    params: { label: input.label, latency: input.latencyMs },
    href: input.href,
    dedupeKey: `status-slow:${input.widgetId}:${input.url}`,
    channels: ALL_CHANNELS,
  });
}

/** A certificate that just entered a worse stage (warn at 14 days, critical at 3, expired). */
export async function checkStatusCert(input: {
  userId: string;
  widgetId: string;
  index: number;
  url: string;
  label: string;
  href: string;
  days: number | null;
}): Promise<void> {
  const key = `cert:${input.widgetId}:${input.url}`;
  const prev = await getNotifyState<{ stage?: CertStage }>(key);
  const stage = certStage(input.days);
  if (certStageWorsened(prev?.stage ?? "ok", stage) && input.days !== null) {
    await notifyUser(input.userId, {
      type: "cert_expiring",
      titleKey:
        stage === "expired"
          ? "notifications.items.certExpired"
          : "notifications.items.certExpiring",
      bodyKey:
        stage === "expired"
          ? "notifications.items.certExpiredBody"
          : "notifications.items.certExpiringBody",
      params: { label: input.label, days: input.days },
      href: input.href,
      dedupeKey: `${key}:${stage}`,
      channels: ALL_CHANNELS,
    });
  }
  if (prev?.stage !== stage) await setNotifyState(key, { stage });
}

// ── A new HomeHub release ─────────────────────────────────────────────────────────────────────

async function watchAppUpdate(): Promise<void> {
  const latest = await fetchLatestReleaseVersion();
  if (!latest || !isNewer(latest, APP_VERSION)) return;
  const key = "app-update";
  const prev = await getNotifyState<{ version?: string | null }>(key);
  if (prev?.version === latest) return;
  await notifyAdmins({
    type: "app_update",
    titleKey: "notifications.items.appUpdate",
    bodyKey: "notifications.items.appUpdateBody",
    params: { version: latest, current: APP_VERSION },
    dedupeKey: `app-update:${latest}`,
    channels: ALL_CHANNELS,
  });
  await setNotifyState(key, { version: latest });
}

// ── The tick ──────────────────────────────────────────────────────────────────────────────────

/** One pass over every watcher (the scheduler calls this once a minute; throttles inside). */
export async function runNotificationWatchers(): Promise<void> {
  await guard(watchContainers);
  await guard(watchHomeAssistant);
  await guard(watchFinapp);
  await guard(watchFamilee);
  await guard(watchProxmox);
  await guard(watchOpenwrt);
  await guard(watchOpenwrtDown);
  await guard(watch3xui);
  await guard(watchNewUsers);
  await guard(watchNewLogins);
  await guard(watchPasswordChanges);
  await guard(watchTwoFactor);
  await guard(watchAppUpdate);
}
