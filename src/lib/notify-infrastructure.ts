/** Domain notification watchers; persistent state and transitions retain their existing contract. */
import { and, eq, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import { integrationConnection, page, user, widget } from "@/db/schema";
import { connectionJson } from "@/lib/connection-http";
import { listContainers } from "@/lib/docker-api";
import { AGENT_PROVIDER_ID } from "@/lib/infra";
import { type NewNotification, notifyUser } from "@/lib/notify";
import {
  HA_UNAVAILABLE_AFTER_MS,
  type HaWatchEntity,
  HOST_DOWN_AFTER_FAILURES,
  haBatteryLevel,
  isHaBatteryLow,
  isHaCritical,
  isHaUnavailable,
  latchStep,
} from "@/lib/notify-rules";
import { getNotifyState, setNotifyState } from "@/lib/notify-state";
import { HA_UNAVAILABLE_ALL_KEY, parseNotificationPrefs } from "@/lib/notify-types";
import { fetchOpenwrtLeases } from "@/lib/openwrt-api";
import { fetchHa, fetchProxmoxResources, fetchReplication, fetchTasks } from "@/lib/proxmox-api";
import { ownedContainerWidgets, safeJson } from "@/lib/tenant";
import { fetchXuiStatus } from "@/lib/three-x-ui";

type ConnectionRow = typeof integrationConnection.$inferSelect;
const ALL_CHANNELS: NewNotification["channels"] = ["bell", "push", "shoutrrr"];
const PROXMOX_POLL_MS = 5 * 60_000;
const OPENWRT_POLL_MS = 15 * 60_000;
export function createInfrastructureWatchers({
  due,
  hostLabel,
  widgetHref,
  guard,
}: {
  due: (key: string, intervalMs: number) => Promise<boolean>;
  guard: (operation: () => Promise<void>) => Promise<void>;
  hostLabel: (connection: ConnectionRow) => string;
  widgetHref: (
    userId: string,
    types: string[],
    match?: (config: Record<string, unknown>) => boolean,
  ) => Promise<string | null>;
}) {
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
  return {
    watchContainers,
    watchHomeAssistant,
    watchProxmox,
    watchOpenwrt,
    watchOpenwrtDown,
    watch3xui,
  };
}
