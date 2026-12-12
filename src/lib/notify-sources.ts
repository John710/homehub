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

import { and, asc, eq, gte, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import { account, integrationConnection, page, session, user, widget } from "@/db/schema";
import { APP_VERSION, isNewer } from "@/lib/app-version";
import { connectionJson } from "@/lib/connection-http";
import { listContainers } from "@/lib/docker-api";
import type { HostMetrics } from "@/lib/host-metrics";
import { AGENT_PROVIDER_ID } from "@/lib/infra";
import { type NewNotification, notifyUser } from "@/lib/notify";
import {
  budgetLevel,
  type CertStage,
  certStage,
  certStageWorsened,
  DISK_ALERT_PERCENT,
  daysUntil,
  describeUserAgent,
  HA_UNAVAILABLE_AFTER_MS,
  type HaWatchEntity,
  HOST_DOWN_AFTER_FAILURES,
  haBatteryLevel,
  isHaBatteryLow,
  isHaCritical,
  isHaUnavailable,
  latchStep,
  loginFingerprint,
} from "@/lib/notify-rules";
import { getNotifyState, setNotifyState } from "@/lib/notify-state";
import { HA_UNAVAILABLE_ALL_KEY, parseNotificationPrefs } from "@/lib/notify-types";
import { fetchOpenwrtLeases } from "@/lib/openwrt-api";
import { fetchHa, fetchProxmoxResources, fetchReplication, fetchTasks } from "@/lib/proxmox-api";
import { fetchLatestReleaseVersion } from "@/lib/release-check";
import type { DiskUsage } from "@/lib/system-metrics";
import { ownedContainerWidgets, safeJson } from "@/lib/tenant";
import { fetchXuiStatus } from "@/lib/three-x-ui";

type ConnectionRow = typeof integrationConnection.$inferSelect;

/** Every real source delivers to all three channels (bell + web-push + shoutrrr). */
const ALL_CHANNELS: NewNotification["channels"] = ["bell", "push", "shoutrrr"];

const FINAPP_POLL_MS = 15 * 60_000;
const FAMILEE_POLL_MS = 6 * 60 * 60_000;
const PROXMOX_POLL_MS = 5 * 60_000;
const OPENWRT_POLL_MS = 15 * 60_000;

// ── Shared helpers ─────────────────────────────────────────────────────────────────────────────

/** The host part of a connection's base URL — connections carry no display name. */
function hostLabel(conn: ConnectionRow): string {
  try {
    return new URL(conn.baseUrl).host;
  } catch {
    return conn.providerId;
  }
}

/** Formats a money amount the way the finapp widgets do, for notification params. */
function formatMoney(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat("ru-RU", { style: "currency", currency }).format(value);
  } catch {
    return `${value} ${currency}`;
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

// ── Containers that stopped ──────────────────────────────────────────────────────────────────

async function watchContainers(): Promise<void> {
  const connections = await db
    .select()
    .from(integrationConnection)
    .where(
      or(
        eq(integrationConnection.providerId, "docker"),
        eq(integrationConnection.providerId, AGENT_PROVIDER_ID),
      ),
    );
  if (connections.length === 0) return;

  const widgets = await ownedContainerWidgets();

  for (const conn of connections) {
    const targets = new Set<string>();
    for (const row of widgets) {
      if (row.ownerId !== conn.userId) continue;
      const config = safeJson(row.configJson);
      if (config.connectionId !== conn.id) continue;
      const items = Array.isArray(config.items) ? config.items : [];
      for (const item of items) {
        const id = (item as { id?: unknown } | null)?.id;
        if (typeof id === "string" && id) targets.add(id);
      }
    }
    if (targets.size === 0) continue;

    let containers: Awaited<ReturnType<typeof listContainers>>;
    try {
      containers = await listContainers(conn);
    } catch {
      continue;
    }

    const key = `containers:${conn.id}`;
    const prev = await getNotifyState<{ states?: Record<string, string> }>(key);
    const current: Record<string, string> = {};
    for (const container of containers) {
      if (!targets.has(container.id)) continue;
      current[container.id] = container.state;
      // Was running last tick, is not now: it stopped under us (not a deploy we watched).
      if (
        prev?.states?.[container.id] === "running" &&
        container.state !== "running" &&
        container.state !== "unknown"
      ) {
        const href = await widgetHref(conn.userId, ["container"], (config) => {
          const items = Array.isArray(config.items) ? config.items : [];
          return items.some((item) => (item as { id?: unknown } | null)?.id === container.id);
        });
        await notifyUser(conn.userId, {
          type: "container_down",
          titleKey: "notifications.items.containerDown",
          bodyKey: "notifications.items.containerDownBody",
          params: { name: container.name || container.id.slice(0, 12), state: container.state },
          href: href ?? undefined,
          dedupeKey: `container-down:${conn.id}:${container.id}`,
          channels: ALL_CHANNELS,
        });
      }
    }
    await setNotifyState(key, { states: current });
  }
}

// ── Home Assistant ────────────────────────────────────────────────────────────────────────────

interface RawHaState {
  entity_id?: string;
  state?: string;
  attributes?: Record<string, unknown> & {
    friendly_name?: string;
    device_class?: string;
  };
}

function toWatchEntity(raw: RawHaState): HaWatchEntity | null {
  const entityId = typeof raw.entity_id === "string" ? raw.entity_id : "";
  if (!entityId) return null;
  const attributes: Record<string, unknown> = {};
  if (typeof raw.attributes?.battery_level === "number") {
    attributes.battery_level = raw.attributes.battery_level;
  }
  return {
    entityId,
    name: raw.attributes?.friendly_name?.trim() || entityId,
    state: typeof raw.state === "string" ? raw.state : "",
    domain: entityId.split(".")[0] ?? "",
    deviceClass:
      typeof raw.attributes?.device_class === "string" && raw.attributes.device_class
        ? raw.attributes.device_class
        : null,
    attributes,
  };
}

interface HaEntityState {
  since?: number | null;
  unavailableAlerted?: boolean;
  batteryAlerted?: boolean;
  criticalAlerted?: boolean;
  prevState?: string | null;
}

const HA_WIDGET_TYPES = [
  "homeassistant-switch",
  "homeassistant-sensor",
  "homeassistant-list",
  "homeassistant-icons",
  "homeassistant-camera",
];

/** Entity ids the user actually put on pages as Home Assistant widgets. */
async function addedHaEntities(userId: string, connectionId: string): Promise<Set<string>> {
  const rows = await db
    .select({ configJson: widget.configJson })
    .from(widget)
    .innerJoin(page, eq(widget.pageId, page.id))
    .where(and(eq(page.userId, userId), inArray(widget.type, HA_WIDGET_TYPES)));
  const out = new Set<string>();
  for (const row of rows) {
    const config = safeJson(row.configJson);
    if (config.connectionId !== connectionId) continue;
    if (typeof config.entity === "string" && config.entity) out.add(config.entity);
    if (Array.isArray(config.entities)) {
      for (const entity of config.entities) {
        if (typeof entity === "string" && entity) out.add(entity);
      }
    }
  }
  return out;
}

async function watchHomeAssistant(): Promise<void> {
  const connections = await db
    .select()
    .from(integrationConnection)
    .where(eq(integrationConnection.providerId, "homeassistant"));
  const now = Date.now();

  for (const conn of connections) {
    let raw: RawHaState[];
    try {
      raw = await connectionJson<RawHaState[]>(conn, "/api/states", "GET", 4 * 1024 * 1024);
    } catch {
      continue;
    }
    const href = await widgetHref(conn.userId, HA_WIDGET_TYPES);
    // Unavailable rings only for entities on the owner's pages, unless the profile switch
    // asks for every entity (battery/critical/presence stay global either way).
    const [prefsRow] = await db
      .select({ prefs: user.notificationPrefsJson })
      .from(user)
      .where(eq(user.id, conn.userId))
      .limit(1);
    const unavailableFromAll =
      parseNotificationPrefs(prefsRow?.prefs)[HA_UNAVAILABLE_ALL_KEY] === true;
    const addedEntities = unavailableFromAll ? null : await addedHaEntities(conn.userId, conn.id);
    const entities = (Array.isArray(raw) ? raw : [])
      .map(toWatchEntity)
      .filter((entity): entity is HaWatchEntity => entity !== null);

    for (const entity of entities) {
      if (
        entity.domain !== "sensor" &&
        entity.domain !== "binary_sensor" &&
        entity.domain !== "device_tracker"
      ) {
        continue;
      }
      const key = `ha:${conn.id}:${entity.entityId}`;
      const prev = (await getNotifyState<HaEntityState>(key)) ?? {};
      const next: HaEntityState = { ...prev };

      // Unavailable for a quarter of an hour: the device (or its integration) is gone.
      // Out of scope (not on any page, and the "all entities" switch is off): the else
      // branch re-arms the latch, so nothing rings and a later scope change starts clean.
      if (
        isHaUnavailable(entity) &&
        (addedEntities === null || addedEntities.has(entity.entityId))
      ) {
        next.since = prev.since ?? now;
        if (!prev.unavailableAlerted && now - next.since >= HA_UNAVAILABLE_AFTER_MS) {
          await notifyUser(conn.userId, {
            type: "ha_unavailable",
            titleKey: "notifications.items.haUnavailable",
            bodyKey: "notifications.items.haUnavailableBody",
            params: { name: entity.name },
            href: href ?? undefined,
            dedupeKey: `ha-unavailable:${conn.id}:${entity.entityId}`,
            channels: ALL_CHANNELS,
          });
          next.unavailableAlerted = true;
        }
      } else {
        next.since = null;
        next.unavailableAlerted = false;
      }

      // A dying battery (state of a battery sensor, or a tracker's battery_level).
      const low = isHaBatteryLow(entity);
      const batteryStep = latchStep(prev.batteryAlerted ?? false, low);
      if (batteryStep.fire) {
        await notifyUser(conn.userId, {
          type: "ha_battery",
          titleKey: "notifications.items.haBattery",
          bodyKey: "notifications.items.haBatteryBody",
          params: { name: entity.name, percent: Math.round(haBatteryLevel(entity) ?? 0) },
          href: href ?? undefined,
          dedupeKey: `ha-battery:${conn.id}:${entity.entityId}`,
          channels: ALL_CHANNELS,
        });
      }
      next.batteryAlerted = batteryStep.alerted;

      // Water, gas, smoke, carbon monoxide: never wait for a second opinion.
      const criticalStep = latchStep(prev.criticalAlerted ?? false, isHaCritical(entity));
      if (criticalStep.fire) {
        await notifyUser(conn.userId, {
          type: "ha_critical",
          titleKey: "notifications.items.haCritical",
          bodyKey: "notifications.items.haCriticalBody",
          params: { name: entity.name },
          href: href ?? undefined,
          dedupeKey: `ha-critical:${conn.id}:${entity.entityId}`,
          channels: ALL_CHANNELS,
        });
      }
      next.criticalAlerted = criticalStep.alerted;

      // Someone came home or left (device_tracker transitions only).
      if (entity.domain === "device_tracker") {
        if (prev.prevState && prev.prevState !== entity.state) {
          if (entity.state === "home") {
            await notifyUser(conn.userId, {
              type: "ha_presence",
              titleKey: "notifications.items.haPresenceHome",
              bodyKey: "notifications.items.haPresenceHomeBody",
              params: { name: entity.name },
              href: href ?? undefined,
              dedupeKey: `ha-presence:${conn.id}:${entity.entityId}:${entity.state}`,
              channels: ALL_CHANNELS,
            });
          } else if (prev.prevState === "home") {
            await notifyUser(conn.userId, {
              type: "ha_presence",
              titleKey: "notifications.items.haPresenceAway",
              bodyKey: "notifications.items.haPresenceAwayBody",
              params: { name: entity.name },
              href: href ?? undefined,
              dedupeKey: `ha-presence:${conn.id}:${entity.entityId}:away`,
              channels: ALL_CHANNELS,
            });
          }
        }
        next.prevState = entity.state;
      }

      if (JSON.stringify(prev) !== JSON.stringify(next)) await setNotifyState(key, next);
    }
  }
}

// ── FinApp finances ───────────────────────────────────────────────────────────────────────────

interface FinappWatchSummary {
  base_currency?: string;
  accounts?: Array<{ id: number; name: string; currency: string; balance: number }>;
  budgets?: Array<{
    id: number;
    name: string | null;
    limit: number;
    spent: number;
    percent: number;
  }>;
  debts?: {
    next?: Array<{ id: number; name: string; type: string; date: string; amount: number }>;
  };
}

async function watchFinappConnection(conn: ConnectionRow): Promise<void> {
  const summary = await connectionJson<FinappWatchSummary>(
    conn,
    "/api/v1/integrations/summary",
    "GET",
    1024 * 1024,
  );
  if (!summary || typeof summary !== "object") return;
  const href = await widgetHref(conn.userId, ["finapp-budgets", "finapp-balance", "finapp-debts"]);

  for (const budget of summary.budgets ?? []) {
    const level = budgetLevel(budget.percent);
    const name = budget.name ?? `#${budget.id}`;
    const params = { name, percent: Math.round(budget.percent) };
    const warnKey = `finapp-budget-warn:${conn.id}:${budget.id}`;
    const overKey = `finapp-budget-over:${conn.id}:${budget.id}`;
    const warnPrev = await getNotifyState<{ alerted?: boolean }>(warnKey);
    const warnStep = latchStep(warnPrev?.alerted ?? false, level !== "ok");
    if (warnStep.fire && level === "warn") {
      await notifyUser(conn.userId, {
        type: "finapp_budget_warn",
        titleKey: "notifications.items.finappBudgetWarn",
        bodyKey: "notifications.items.finappBudgetWarnBody",
        params,
        href: href ?? undefined,
        dedupeKey: warnKey,
        channels: ALL_CHANNELS,
      });
    }
    if (warnPrev?.alerted !== warnStep.alerted)
      await setNotifyState(warnKey, { alerted: warnStep.alerted });

    const overPrev = await getNotifyState<{ alerted?: boolean }>(overKey);
    const overStep = latchStep(overPrev?.alerted ?? false, level === "over");
    if (overStep.fire) {
      await notifyUser(conn.userId, {
        type: "finapp_budget_over",
        titleKey: "notifications.items.finappBudgetOver",
        bodyKey: "notifications.items.finappBudgetOverBody",
        params,
        href: href ?? undefined,
        dedupeKey: overKey,
        channels: ALL_CHANNELS,
      });
    }
    if (overPrev?.alerted !== overStep.alerted)
      await setNotifyState(overKey, { alerted: overStep.alerted });
  }

  for (const account of summary.accounts ?? []) {
    const key = `finapp-neg:${conn.id}:${account.id}`;
    const prev = await getNotifyState<{ alerted?: boolean }>(key);
    const step = latchStep(prev?.alerted ?? false, account.balance < 0);
    if (step.fire) {
      await notifyUser(conn.userId, {
        type: "finapp_negative",
        titleKey: "notifications.items.finappNegative",
        bodyKey: "notifications.items.finappNegativeBody",
        params: {
          account: account.name,
          balance: formatMoney(account.balance, account.currency),
        },
        href: href ?? undefined,
        dedupeKey: key,
        channels: ALL_CHANNELS,
      });
    }
    if (prev?.alerted !== step.alerted) await setNotifyState(key, { alerted: step.alerted });
  }

  const nextDebt = summary.debts?.next?.[0];
  if (nextDebt) {
    const days = daysUntil(nextDebt.date);
    if (days === 0 || days === 1) {
      const key = `finapp-debt:${conn.id}:${nextDebt.id}:${nextDebt.date}`;
      const prev = await getNotifyState<{ alerted?: boolean }>(key);
      const step = latchStep(prev?.alerted ?? false, true);
      if (step.fire) {
        const variant = days === 0 ? "Today" : "Tomorrow";
        await notifyUser(conn.userId, {
          type: "finapp_debt_due",
          titleKey: `notifications.items.finappDebt${variant}`,
          bodyKey: `notifications.items.finappDebt${variant}Body`,
          params: {
            name: nextDebt.name,
            amount: formatMoney(nextDebt.amount, summary.base_currency ?? ""),
            date: nextDebt.date,
          },
          href: href ?? undefined,
          dedupeKey: key,
          channels: ALL_CHANNELS,
        });
      }
      if (prev?.alerted !== step.alerted) await setNotifyState(key, { alerted: step.alerted });
    }
  }
}

async function watchFinapp(): Promise<void> {
  const connections = await db
    .select()
    .from(integrationConnection)
    .where(eq(integrationConnection.providerId, "finapp"));
  for (const conn of connections) {
    if (!(await due(`finapp-poll:${conn.id}`, FINAPP_POLL_MS))) continue;
    await guard(() => watchFinappConnection(conn));
  }
}

// ── Familee birthdays ─────────────────────────────────────────────────────────────────────────

export async function watchFamilee(): Promise<void> {
  const connections = await db
    .select()
    .from(integrationConnection)
    .where(eq(integrationConnection.providerId, "familee"));
  for (const conn of connections) {
    if (!(await due(`familee-poll:${conn.id}`, FAMILEE_POLL_MS))) continue;
    await guard(async () => {
      const answer = await connectionJson<{
        items?: Array<{ id: string; name: string; date: string; inDays: number; turns: number }>;
      }>(conn, "/api/integrations/birthdays?days=2", "GET", 256 * 1024);
      const href = await widgetHref(conn.userId, ["familee"]);
      for (const item of answer?.items ?? []) {
        if (item.inDays > 1) continue;
        const variant = item.inDays <= 0 ? "Today" : "Tomorrow";
        const key = `familee-bday:${conn.id}:${item.id}:${item.date}:${variant}`;
        const prev = await getNotifyState<{ alerted?: boolean }>(key);
        const step = latchStep(prev?.alerted ?? false, true);
        if (step.fire) {
          await notifyUser(conn.userId, {
            type: "familee_birthday",
            titleKey: `notifications.items.famileeBirthday${variant}`,
            bodyKey: `notifications.items.famileeBirthday${variant}Body`,
            params: { name: item.name, turns: item.turns },
            href: href ?? undefined,
            dedupeKey: key,
            channels: ALL_CHANNELS,
          });
        }
        if (prev?.alerted !== step.alerted) await setNotifyState(key, { alerted: step.alerted });
      }
    });
  }
}

// ── Proxmox nodes and guests ──────────────────────────────────────────────────────────────────

async function watchProxmoxConnection(conn: ConnectionRow): Promise<void> {
  const resources = await fetchProxmoxResources(conn);
  const key = `proxmox:${conn.id}`;
  const prev = await getNotifyState<{
    nodes?: Record<string, string>;
    guests?: Record<string, string>;
  }>(key);

  const nodes: Record<string, string> = {};
  const guests: Record<string, string> = {};
  const guestNames = new Map<string, { name: string; node: string }>();
  for (const resource of resources) {
    if (resource.kind === "node" && resource.name) {
      nodes[resource.name] = resource.status ?? "";
    } else if ((resource.kind === "vm" || resource.kind === "lxc") && resource.id) {
      guests[resource.id] = resource.status ?? "";
      guestNames.set(resource.id, {
        name: resource.name ?? resource.id,
        node: resource.node ?? "",
      });
    }
  }

  // First sighting only seeds the map — a guest already stopped is not news.
  // Node entries report "online" (guests report "running") — both mean up here.
  const nodeUp = (s: string) => s === "running" || s === "online";
  if (prev) {
    for (const [name, status] of Object.entries(nodes)) {
      if (prev.nodes?.[name] !== undefined && nodeUp(prev.nodes[name]) && !nodeUp(status)) {
        await notifyUser(conn.userId, {
          type: "proxmox_node",
          titleKey: "notifications.items.proxmoxNode",
          bodyKey: "notifications.items.proxmoxNodeBody",
          params: { node: name },
          dedupeKey: `proxmox-node:${conn.id}:${name}`,
          channels: ALL_CHANNELS,
        });
      }
    }
    for (const [name, was] of Object.entries(prev.nodes ?? {})) {
      if (nodeUp(was) && !(name in nodes)) {
        await notifyUser(conn.userId, {
          type: "proxmox_node",
          titleKey: "notifications.items.proxmoxNode",
          bodyKey: "notifications.items.proxmoxNodeBody",
          params: { node: name },
          dedupeKey: `proxmox-node:${conn.id}:${name}`,
          channels: ALL_CHANNELS,
        });
      }
    }
    for (const [id, status] of Object.entries(guests)) {
      if (prev.guests?.[id] === "running" && status !== "running") {
        const guest = guestNames.get(id);
        await notifyUser(conn.userId, {
          type: "proxmox_vm",
          titleKey: "notifications.items.proxmoxVm",
          bodyKey: "notifications.items.proxmoxVmBody",
          params: { name: guest?.name ?? id, node: guest?.node ?? "" },
          dedupeKey: `proxmox-vm:${conn.id}:${id}`,
          channels: ALL_CHANNELS,
        });
      }
    }
  }
  await setNotifyState(key, { nodes, guests });

  // A storage crossing the alert level (latched per storage, re-arms below it).
  for (const storage of resources.filter((r) => r.kind === "storage")) {
    if (storage.disk === null || storage.maxdisk === null || storage.maxdisk <= 0) continue;
    const percent = Math.round((storage.disk / storage.maxdisk) * 100);
    const skey = `proxmox-storage:${conn.id}:${storage.id}`;
    const prevStorage = await getNotifyState<{ alerted?: boolean }>(skey);
    const step = latchStep(prevStorage?.alerted ?? false, percent >= 90);
    if (step.fire) {
      await notifyUser(conn.userId, {
        type: "proxmox_storage",
        titleKey: "notifications.items.proxmoxStorage",
        bodyKey: "notifications.items.proxmoxStorageBody",
        params: { storage: storage.name, node: storage.node, percent },
        dedupeKey: skey,
        channels: ALL_CHANNELS,
      });
    }
    if (prevStorage?.alerted !== step.alerted) {
      await setNotifyState(skey, { alerted: step.alerted });
    }
  }

  // Failed backup runs (vzdump tasks that ended in an error) — once per run.
  try {
    const tasks = await fetchTasks(conn, 25);
    for (const task of tasks) {
      if (
        task.type !== "vzdump" ||
        task.status === "running" ||
        !task.exitstatus ||
        task.exitstatus === "OK"
      ) {
        continue;
      }
      const bkey = `proxmox-backup:${conn.id}:${task.upid}`;
      const prevBackup = await getNotifyState<{ alerted?: boolean }>(bkey);
      if (prevBackup?.alerted) continue;
      await setNotifyState(bkey, { alerted: true });
      await notifyUser(conn.userId, {
        type: "proxmox_backup",
        titleKey: "notifications.items.proxmoxBackup",
        bodyKey: "notifications.items.proxmoxBackupBody",
        params: {
          name: `vzdump ${task.guestId}`.trim(),
          status: task.exitstatus.slice(0, 80),
        },
        dedupeKey: bkey,
        channels: ALL_CHANNELS,
      });
    }
  } catch {
    // The next poll retries.
  }

  // Replication jobs whose last sync failed.
  try {
    const jobs = await fetchReplication(conn);
    for (const job of jobs) {
      if (!job.enabled || !job.lastExitStatus || job.lastExitStatus === "OK") continue;
      const rkey = `proxmox-replication:${conn.id}:${job.id}:${job.lastSync ?? ""}`;
      const prevReplication = await getNotifyState<{ alerted?: boolean }>(rkey);
      if (prevReplication?.alerted) continue;
      await setNotifyState(rkey, { alerted: true });
      await notifyUser(conn.userId, {
        type: "proxmox_replication",
        titleKey: "notifications.items.proxmoxReplication",
        bodyKey: "notifications.items.proxmoxReplicationBody",
        params: { job: job.id, status: job.lastExitStatus.slice(0, 80) },
        dedupeKey: rkey,
        channels: ALL_CHANNELS,
      });
    }
  } catch {
    // The next poll retries.
  }

  // HA resources that are not started (latched per resource while it stays down).
  try {
    const ha = await fetchHa(conn);
    for (const res of ha.resources) {
      if (!res.sid) continue;
      const hkey = `proxmox-ha:${conn.id}:${res.sid}`;
      const prevHa = await getNotifyState<{ alerted?: boolean; state?: string }>(hkey);
      const active = res.state !== "" && res.state !== "started";
      const step = latchStep(prevHa?.alerted ?? false, active);
      if (step.fire) {
        await notifyUser(conn.userId, {
          type: "proxmox_ha",
          titleKey: "notifications.items.proxmoxHa",
          bodyKey: "notifications.items.proxmoxHaBody",
          params: { sid: res.sid, node: res.node, state: res.state },
          dedupeKey: hkey,
          channels: ALL_CHANNELS,
        });
      }
      if (prevHa?.alerted !== step.alerted || prevHa?.state !== res.state) {
        await setNotifyState(hkey, { alerted: step.alerted, state: res.state });
      }
    }
  } catch {
    // The next poll retries.
  }
}

async function watchProxmox(): Promise<void> {
  const connections = await db
    .select()
    .from(integrationConnection)
    .where(eq(integrationConnection.providerId, "proxmox"));
  for (const conn of connections) {
    if (!(await due(`proxmox-poll:${conn.id}`, PROXMOX_POLL_MS))) continue;
    await guard(() => watchProxmoxConnection(conn));
  }
}

// ── OpenWrt: a new device joining the home network ────────────────────────────────────────────

async function watchOpenwrt(): Promise<void> {
  const connections = await db
    .select()
    .from(integrationConnection)
    .where(eq(integrationConnection.providerId, "openwrt"));
  for (const conn of connections) {
    if (!(await due(`openwrt-poll:${conn.id}`, OPENWRT_POLL_MS))) continue;
    await guard(async () => {
      const leases = await fetchOpenwrtLeases(conn);
      const key = `openwrt:${conn.id}`;
      const prev = await getNotifyState<{ macs?: string[] }>(key);
      // First successful read only learns the household — nobody "joined" just now. An empty
      // stored set seeds too: it means the lease parser saw nothing until now.
      if (!prev || (prev.macs ?? []).length === 0) {
        await setNotifyState(key, { macs: leases.map((lease) => lease.mac) });
        return;
      }
      const seen = new Set(prev.macs ?? []);
      for (const lease of leases) {
        if (seen.has(lease.mac)) continue;
        seen.add(lease.mac);
        await notifyUser(conn.userId, {
          type: "network_new_device",
          titleKey: "notifications.items.networkNewDevice",
          bodyKey: "notifications.items.networkNewDeviceBody",
          params: {
            name: lease.hostname || lease.mac,
            address: lease.ip,
            mac: lease.mac,
          },
          dedupeKey: `openwrt-device:${conn.id}:${lease.mac}`,
          channels: ALL_CHANNELS,
        });
      }
      await setNotifyState(key, { macs: [...seen].slice(-1000) });
    });
  }
}

// ── Account security ──────────────────────────────────────────────────────────────────────────

/** New accounts since the watermark ring the administrators; the first tick only seeds it. */
async function watchNewUsers(): Promise<void> {
  const key = "security:users";
  const prev = await getNotifyState<{ at?: number; idsAt?: string[] }>(key);
  const now = Math.floor(Date.now() / 1000) * 1000;
  if (!prev?.at) {
    const current = await db
      .select({ id: user.id })
      .from(user)
      .where(gte(user.createdAt, new Date(now)));
    await setNotifyState(key, { at: now, idsAt: current.map((row) => row.id) });
    return;
  }
  const fresh = await db
    .select({ id: user.id, name: user.name, email: user.email, createdAt: user.createdAt })
    .from(user)
    .where(gte(user.createdAt, new Date(Math.floor(prev.at / 1000) * 1000)))
    .orderBy(asc(user.createdAt), asc(user.id));
  for (const created of fresh) {
    if (created.createdAt.getTime() === prev.at && prev.idsAt?.includes(created.id)) continue;
    await notifyAdmins({
      type: "security_new_user",
      titleKey: "notifications.items.securityNewUser",
      bodyKey: "notifications.items.securityNewUserBody",
      params: { name: created.name, email: created.email },
      dedupeKey: `user:${created.id}`,
      channels: ALL_CHANNELS,
    });
  }
  if (fresh.length > 0) {
    const at = fresh[fresh.length - 1].createdAt.getTime();
    await setNotifyState(key, {
      at,
      idsAt: fresh.filter((row) => row.createdAt.getTime() === at).map((row) => row.id),
    });
  }
}

/** A sign-in from an ip/device the user has never signed in with. */
async function watchNewLogins(): Promise<void> {
  const key = "security:logins";
  const prev = await getNotifyState<{
    at?: number;
    seen?: Record<string, string[]>;
  }>(key);
  const now = Math.floor(Date.now() / 1000) * 1000;
  if (!prev?.at) {
    // Seed with every fingerprint the existing sessions carry: they are history, not news.
    const existing = await db
      .select({
        userId: session.userId,
        ipAddress: session.ipAddress,
        userAgent: session.userAgent,
      })
      .from(session);
    const seen: Record<string, string[]> = {};
    for (const row of existing) {
      let list = seen[row.userId];
      if (!list) {
        list = [];
        seen[row.userId] = list;
      }
      const fingerprint = loginFingerprint(row.ipAddress, row.userAgent);
      if (!list.includes(fingerprint)) list.push(fingerprint);
    }
    await setNotifyState(key, { at: now, seen });
    return;
  }

  const fresh = await db
    .select({
      userId: session.userId,
      ipAddress: session.ipAddress,
      userAgent: session.userAgent,
      createdAt: session.createdAt,
    })
    .from(session)
    .where(gte(session.createdAt, new Date(Math.floor(prev.at / 1000) * 1000)))
    .orderBy(asc(session.createdAt), asc(session.id));
  const seen: Record<string, string[]> = prev.seen ?? {};
  let changed = false;
  for (const login of fresh) {
    const fingerprint = loginFingerprint(login.ipAddress, login.userAgent);
    let list = seen[login.userId];
    if (!list) {
      list = [];
      seen[login.userId] = list;
    }
    if (list.includes(fingerprint)) continue;
    list.push(fingerprint);
    changed = true;
    await notifyUser(login.userId, {
      type: "security_new_login",
      titleKey: "notifications.items.securityNewLogin",
      bodyKey: "notifications.items.securityNewLoginBody",
      params: {
        device: describeUserAgent(login.userAgent),
        ip: login.ipAddress || "—",
      },
      dedupeKey: `login:${login.userId}:${fingerprint}`,
      channels: ALL_CHANNELS,
    });
  }
  const watermark =
    fresh.length > 0 ? Math.max(prev.at, ...fresh.map((row) => row.createdAt.getTime())) : prev.at;
  if (changed || watermark !== prev.at) await setNotifyState(key, { at: watermark, seen });
}

/** A credential account whose password was set again (its updatedAt moved). */
async function watchPasswordChanges(): Promise<void> {
  const key = "security:passwords";
  const prev = await getNotifyState<{ stamps?: Record<string, number> }>(key);
  const rows = await db
    .select({ id: account.id, userId: account.userId, updatedAt: account.updatedAt })
    .from(account)
    .where(eq(account.providerId, "credential"));
  const stamps: Record<string, number> = {};
  for (const row of rows) stamps[row.id] = row.updatedAt.getTime();

  if (!prev?.stamps) {
    await setNotifyState(key, { stamps });
    return;
  }
  for (const row of rows) {
    const before = prev.stamps[row.id];
    if (before === undefined || before === stamps[row.id]) continue;
    await notifyUser(row.userId, {
      type: "security_password",
      titleKey: "notifications.items.securityPassword",
      bodyKey: "notifications.items.securityPasswordBody",
      params: {},
      dedupeKey: `password:${row.id}:${stamps[row.id]}`,
      channels: ALL_CHANNELS,
    });
  }
  await setNotifyState(key, { stamps });
}

/** Two-factor authentication switched off (the on→off edge; turning it on is the user's own doing). */
async function watchTwoFactor(): Promise<void> {
  const key = "security:2fa";
  const prev = await getNotifyState<{ enabled?: Record<string, boolean> }>(key);
  const rows = await db.select({ id: user.id, twoFactorEnabled: user.twoFactorEnabled }).from(user);
  const enabled: Record<string, boolean> = {};
  for (const row of rows) enabled[row.id] = row.twoFactorEnabled ?? false;

  if (!prev?.enabled) {
    await setNotifyState(key, { enabled });
    return;
  }
  for (const row of rows) {
    if (prev.enabled[row.id] === true && enabled[row.id] === false) {
      await notifyUser(row.id, {
        type: "security_2fa",
        titleKey: "notifications.items.security2fa",
        bodyKey: "notifications.items.security2faBody",
        params: {},
        dedupeKey: `2fa-off:${row.id}:${Date.now()}`,
        channels: ALL_CHANNELS,
      });
    }
  }
  await setNotifyState(key, { enabled });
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
// ── 3x-ui panel and Xray availability ─────────────────────────────────────────────────────────

async function watch3xui(): Promise<void> {
  const connections = await db
    .select()
    .from(integrationConnection)
    .where(eq(integrationConnection.providerId, "3x-ui"));
  for (const conn of connections) {
    const key = `xui:${conn.id}`;
    const prev = await getNotifyState<{
      failures?: number;
      downAlerted?: boolean;
      xrayAlerted?: boolean;
    }>(key);
    let status: Awaited<ReturnType<typeof fetchXuiStatus>> | null = null;
    try {
      status = await fetchXuiStatus(conn);
    } catch {
      status = null;
    }
    if (!status) {
      const failures = (prev?.failures ?? 0) + 1;
      const downAlerted = prev?.downAlerted ?? false;
      if (!downAlerted && failures >= HOST_DOWN_AFTER_FAILURES) {
        await notifyUser(conn.userId, {
          type: "xui_down",
          titleKey: "notifications.items.xuiDown",
          bodyKey: "notifications.items.xuiDownBody",
          params: { host: hostLabel(conn) },
          dedupeKey: `xui-down:${conn.id}`,
          channels: ALL_CHANNELS,
        });
        await setNotifyState(key, {
          failures,
          downAlerted: true,
          xrayAlerted: prev?.xrayAlerted ?? false,
        });
      } else if (prev?.failures !== failures) {
        await setNotifyState(key, {
          failures,
          downAlerted,
          xrayAlerted: prev?.xrayAlerted ?? false,
        });
      }
      continue;
    }
    const xrayStopped = status.xrayState !== null && !/run|start|active/i.test(status.xrayState);
    if (xrayStopped && !prev?.xrayAlerted) {
      await notifyUser(conn.userId, {
        type: "xui_down",
        titleKey: "notifications.items.xuiStopped",
        bodyKey: "notifications.items.xuiStoppedBody",
        params: { host: hostLabel(conn) },
        dedupeKey: `xui-xray:${conn.id}`,
        channels: ALL_CHANNELS,
      });
    }
    const next = { failures: 0, downAlerted: false, xrayAlerted: xrayStopped };
    if (JSON.stringify(prev) !== JSON.stringify(next)) await setNotifyState(key, next);
  }
}

// ── OpenWrt router availability ─────────────────────────────────────────────────────────────────

async function watchOpenwrtDown(): Promise<void> {
  const connections = await db
    .select()
    .from(integrationConnection)
    .where(eq(integrationConnection.providerId, "openwrt"));
  for (const conn of connections) {
    if (!(await due(`openwrt-down-poll:${conn.id}`, 60_000))) continue;
    const key = `openwrt-down:${conn.id}`;
    const prev = await getNotifyState<{ failures?: number; alerted?: boolean }>(key);
    try {
      await fetchOpenwrtLeases(conn);
      if (prev?.failures || prev?.alerted) {
        await setNotifyState(key, { failures: 0, alerted: false });
      }
    } catch {
      const failures = (prev?.failures ?? 0) + 1;
      const alerted = prev?.alerted ?? false;
      if (!alerted && failures >= HOST_DOWN_AFTER_FAILURES) {
        await notifyUser(conn.userId, {
          type: "openwrt_down",
          titleKey: "notifications.items.openwrtDown",
          bodyKey: "notifications.items.openwrtDownBody",
          params: { host: hostLabel(conn) },
          dedupeKey: key,
          channels: ALL_CHANNELS,
        });
        await setNotifyState(key, { failures, alerted: true });
      } else if (prev?.failures !== failures) {
        await setNotifyState(key, { failures, alerted });
      }
    }
  }
}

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
