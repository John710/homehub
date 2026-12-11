/**
 * HomeHub — pure decision rules for the notification watchers.
 *
 * The watchers (lib/notify-sources.ts) fetch the world and ask these helpers what it means:
 * which stage a certificate is in, whether a Home Assistant entity is crying for help, which
 * budget threshold a percent crossed. Keeping the rules pure (no DB, no network) is what makes
 * them unit-testable — the watcher itself stays thin orchestration, much like lib/docker.ts
 * next to lib/docker-api.ts.
 */

import { createHash } from "node:crypto";

/** A disk this full (percent used) deserves a notification. */
export const DISK_ALERT_PERCENT = 90;
/** A check slower than this (ms) counts as degraded. */
export const SLOW_LATENCY_MS = 5000;
/** A Home Assistant entity must stay unavailable this long (ms) before it rings. */
export const HA_UNAVAILABLE_AFTER_MS = 15 * 60_000;
/** A battery sensor at or below this percent rings. */
export const HA_BATTERY_LOW_PERCENT = 15;
/** Consecutive failed agent polls before the host counts as down. */
export const HOST_DOWN_AFTER_FAILURES = 3;

// ── Level latch ────────────────────────────────────────────────────────────────────────────────

/**
 * The latch behind level-triggered sources (disk full, budget spent, …): fire once when the
 * condition turns true, stay quiet while it holds, re-arm when it clears. `alerted` is the
 * stored latch; the result is whether to ring now and the new latch to store.
 */
export function latchStep(alerted: boolean, active: boolean): { fire: boolean; alerted: boolean } {
  return { fire: active && !alerted, alerted: active };
}

// ── Certificates ───────────────────────────────────────────────────────────────────────────────

export type CertStage = "ok" | "warn" | "critical" | "expired";

/** The stage of a certificate with `days` days left: warn at two weeks, critical at three days. */
export function certStage(days: number | null): CertStage {
  if (days === null) return "ok";
  if (days <= 0) return "expired";
  if (days <= 3) return "critical";
  if (days <= 14) return "warn";
  return "ok";
}

const CERT_STAGE_ORDER: Record<CertStage, number> = {
  ok: 0,
  warn: 1,
  critical: 2,
  expired: 3,
};

/** Whether moving from `previous` to `next` stage is a worsening worth ringing about. */
export function certStageWorsened(previous: CertStage, next: CertStage): boolean {
  return CERT_STAGE_ORDER[next] > CERT_STAGE_ORDER[previous];
}

// ── Home Assistant entities ────────────────────────────────────────────────────────────────────

/** The slice of an HA entity the watchers read (mirrors the /api/homeassistant shape). */
export interface HaWatchEntity {
  entityId: string;
  name: string;
  state: string;
  /** The entity's domain (sensor, binary_sensor, device_tracker, …). */
  domain: string;
  deviceClass: string | null;
  attributes: Record<string, unknown>;
}

/** Domains whose silence means a device died (automations and scenes are not devices). */
export const HA_WATCHED_DOMAINS = ["sensor", "binary_sensor", "device_tracker"] as const;

/** Binary sensors that must never be ignored when they trip: water, gas, smoke, carbon monoxide. */
export const HA_CRITICAL_DEVICE_CLASSES = ["moisture", "gas", "smoke", "carbon_monoxide"] as const;

/** Whether the entity is in a critical tripped state (a leak, gas, smoke…). */
export function isHaCritical(entity: HaWatchEntity): boolean {
  return (
    entity.domain === "binary_sensor" &&
    entity.deviceClass !== null &&
    (HA_CRITICAL_DEVICE_CLASSES as readonly string[]).includes(entity.deviceClass) &&
    entity.state === "on"
  );
}

/** Whether the entity reports itself unavailable (or never reported at all). */
export function isHaUnavailable(entity: HaWatchEntity): boolean {
  return entity.state === "unavailable" || entity.state === "unknown";
}

/**
 * The battery level (%) an entity reports, or null: a battery sensor's state, or the
 * battery_level attribute some trackers carry. Non-numeric states ("unknown") give null.
 */
export function haBatteryLevel(entity: HaWatchEntity): number | null {
  if (entity.deviceClass === "battery") {
    const value = Number(entity.state);
    if (Number.isFinite(value) && entity.state.trim() !== "") return value;
  }
  const attribute = entity.attributes.battery_level;
  if (typeof attribute === "number" && Number.isFinite(attribute)) return attribute;
  return null;
}

/** Whether the battery just crossed into the low zone. */
export function isHaBatteryLow(entity: HaWatchEntity): boolean {
  const level = haBatteryLevel(entity);
  return level !== null && level <= HA_BATTERY_LOW_PERCENT;
}

// ── FinApp summary ─────────────────────────────────────────────────────────────────────────────

/** Which budget threshold a spent percent crossed: 100 (over) wins over 80 (warn). */
export function budgetLevel(percent: number): "ok" | "warn" | "over" {
  if (percent >= 100) return "over";
  if (percent >= 80) return "warn";
  return "ok";
}

/**
 * Whole days from today until a "YYYY-MM-DD" date (0 = today, 1 = tomorrow), or null when the
 * value is not a plain date. Compared on calendar days in the server's timezone.
 */
export function daysUntil(dateValue: string, now: Date = new Date()): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateValue.trim());
  if (!match) return null;
  const due = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((due.getTime() - today.getTime()) / 86_400_000);
}

// ── Security fingerprints ──────────────────────────────────────────────────────────────────────

/** A stable short fingerprint of a sign-in: where from and with what. Stored, never the raw UA. */
export function loginFingerprint(ip: string | null, userAgent: string | null): string {
  const raw = `${ip ?? ""}|${userAgent ?? ""}`;
  return createHash("sha256").update(raw).digest("hex").slice(0, 32);
}

/** A short human label for a user agent ("Chrome · Windows"), for the notification body. */
export function describeUserAgent(userAgent: string | null | undefined): string {
  const ua = userAgent ?? "";
  if (!ua) return "—";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Browser";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad|iPod/.test(ua)
        ? "iOS"
        : /Mac OS X|Macintosh/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return os ? `${browser} · ${os}` : browser;
}

// ── OpenWrt DHCP leases ────────────────────────────────────────────────────────────────────────

export interface DhcpLease {
  mac: string;
  ip: string;
  hostname: string;
}

/**
 * Normalizes the leases of OpenWrt's luci-rpc getDHCPLeases. Generations spell the fields
 * differently — older: mac/ip/hostname; current: macaddr/ipaddr/hostname — accept both.
 */
export function parseDhcpLeases(payload: unknown): DhcpLease[] {
  if (!Array.isArray(payload)) return [];
  const out: DhcpLease[] = [];
  for (const entry of payload) {
    if (entry === null || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    const macRaw = row.mac ?? row.macaddr;
    const mac = typeof macRaw === "string" ? macRaw.trim().toLowerCase() : "";
    if (!mac) continue;
    const ipRaw = row.ip ?? row.ipaddr ?? row.address;
    const hostRaw = row.hostname ?? row.host ?? row.name;
    out.push({
      mac,
      ip: typeof ipRaw === "string" ? ipRaw : "",
      hostname: typeof hostRaw === "string" ? hostRaw : "",
    });
  }
  return out;
}
