/**
 * HomeHub — the catalogue of notification sources the user can switch on and off.
 *
 * One entry per `type` a notification can carry: the profile renders a switch per entry
 * (grouped), the server drops a notification whose type the recipient turned off, and the
 * background watchers raise only these types (plus the unswitchable "test"). A type missing
 * from the stored preferences means "on" — sources added later must not stay silent until
 * the user finds the switch. Pure module: safe to import from client components.
 */

export const NOTIFICATION_GROUPS = [
  { id: "services", labelKey: "profile.notifGroups.services" },
  { id: "homeassistant", labelKey: "profile.notifGroups.homeassistant" },
  { id: "finances", labelKey: "profile.notifGroups.finances" },
  { id: "family", labelKey: "profile.notifGroups.family" },
  { id: "security", labelKey: "profile.notifGroups.security" },
  { id: "network", labelKey: "profile.notifGroups.network" },
] as const;

export type NotificationGroupId = (typeof NOTIFICATION_GROUPS)[number]["id"];

export interface NotificationSourceDef {
  /** The `type` stored on the notification row (and the preferences key). */
  type: string;
  group: NotificationGroupId;
  /** Message key of the switch label in the profile. */
  labelKey: string;
  /** Message key of the one-line explanation under the label. */
  hintKey: string;
}

const source = (type: string, group: NotificationGroupId): NotificationSourceDef => ({
  type,
  group,
  labelKey: `profile.notifSources.${type}`,
  hintKey: `profile.notifHints.${type}`,
});

export const NOTIFICATION_SOURCES: NotificationSourceDef[] = [
  // Services and containers.
  source("image_update", "services"),
  source("container_down", "services"),
  source("status_down", "services"),
  source("status_up", "services"),
  source("status_slow", "services"),
  source("cert_expiring", "services"),
  source("host_down", "services"),
  source("disk_full", "services"),
  source("app_update", "services"),
  // Home Assistant.
  source("ha_unavailable", "homeassistant"),
  source("ha_battery", "homeassistant"),
  source("ha_critical", "homeassistant"),
  source("ha_presence", "homeassistant"),
  // FinApp finances.
  source("finapp_budget_warn", "finances"),
  source("finapp_budget_over", "finances"),
  source("finapp_negative", "finances"),
  source("finapp_debt_due", "finances"),
  // Familee.
  source("familee_birthday", "family"),
  // Account security.
  source("security_new_login", "security"),
  source("security_new_user", "security"),
  source("security_password", "security"),
  source("security_2fa", "security"),
  // Network and hypervisor.
  source("proxmox_node", "network"),
  source("proxmox_vm", "network"),
  source("network_new_device", "network"),
];

const KNOWN_TYPES = new Set(NOTIFICATION_SOURCES.map((entry) => entry.type));

/** Whether `type` is one of the switchable sources (the "test" type deliberately is not). */
export function isNotificationType(type: string): boolean {
  return KNOWN_TYPES.has(type);
}

export type NotificationPrefs = Record<string, boolean>;

/** Parses the stored preferences JSON; anything unreadable means "everything on". */
export function parseNotificationPrefs(raw: string | null | undefined): NotificationPrefs {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: NotificationPrefs = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "boolean") out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

/** Whether notifications of this type reach the user; unknown/absent means on. */
export function isNotificationEnabled(prefs: NotificationPrefs, type: string): boolean {
  if (!isNotificationType(type)) return true;
  return prefs[type] !== false;
}

/** The full switchboard for the profile UI: every known type, defaulting to on. */
export function resolveNotificationPrefs(prefs: NotificationPrefs): NotificationPrefs {
  const out: NotificationPrefs = {};
  for (const entry of NOTIFICATION_SOURCES) out[entry.type] = prefs[entry.type] !== false;
  return out;
}
