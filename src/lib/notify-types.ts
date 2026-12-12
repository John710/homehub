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
  source("xui_down", "services"),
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
  source("openwrt_down", "network"),
  source("proxmox_storage", "network"),
  source("proxmox_backup", "network"),
  source("proxmox_replication", "network"),
  source("proxmox_ha", "network"),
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

/**
 * Whether one shoutrrr target is a usable address: it must carry a scheme
 * (`gotify://host/token`, `https://…`). A bare token/host has no service to route to —
 * the shoutrrr CLI answers "unknown service" and nothing is delivered.
 */
export function isValidShoutrrrTarget(target: string): boolean {
  return /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(target.trim());
}

/** Newlines separate targets; legacy commas split only before another URL scheme. */
export function splitShoutrrrTargets(value: string): string[] {
  return value
    .split(/\r?\n|,\s*(?=[a-zA-Z][a-zA-Z0-9+.-]*:\/\/)/)
    .map((target) => target.trim())
    .filter(Boolean);
}

/** Whether every comma-separated target of a shoutrrr field value is usable. */
export function shoutrrrTargetsValid(value: string): boolean {
  const targets = splitShoutrrrTargets(value);
  return targets.length > 0 && targets.every(isValidShoutrrrTarget);
}

/**
 * The shoutrrr providers the profile field knows (the same list as in FinApp): the key is
 * the URL scheme, the placeholder shows the address shape for the chosen service, and the
 * docs link opens that service's page in the Shoutrrr documentation. Labels are the
 * services' own names; "custom" is a plain http(s) webhook.
 */
export interface ShoutrrrProviderDef {
  key: string;
  label: string;
  placeholder: string;
  docsUrl: string;
}

export const SHOUTRRR_PROVIDERS: ShoutrrrProviderDef[] = [
  {
    key: "telegram",
    label: "Telegram",
    placeholder: "telegram://bot-token@telegram?chats=@channel-1,chat-id-1",
    docsUrl: "https://shoutrrr.nickfedor.com/latest/services/chat/telegram/",
  },
  {
    key: "discord",
    label: "Discord",
    placeholder: "discord://token@id",
    docsUrl: "https://shoutrrr.nickfedor.com/latest/services/chat/discord/",
  },
  {
    key: "gotify",
    label: "Gotify",
    placeholder: "gotify://gotify-host/token",
    docsUrl: "https://shoutrrr.nickfedor.com/latest/services/push/gotify/",
  },
  {
    key: "slack",
    label: "Slack",
    placeholder: "slack://token-a/token-b/token-c",
    docsUrl: "https://shoutrrr.nickfedor.com/latest/services/chat/slack/",
  },
  {
    key: "matrix",
    label: "Matrix",
    placeholder: "matrix://username:password@host:port/?rooms=!roomID1",
    docsUrl: "https://shoutrrr.nickfedor.com/latest/services/chat/matrix/",
  },
  {
    key: "ntfy",
    label: "Ntfy",
    placeholder: "ntfy://username:password@ntfy.sh/topic",
    docsUrl: "https://shoutrrr.nickfedor.com/latest/services/push/ntfy/",
  },
  {
    key: "pushover",
    label: "Pushover",
    placeholder: "pushover://shoutrrr:apiToken@userKey/?devices=device1",
    docsUrl: "https://shoutrrr.nickfedor.com/latest/services/push/pushover/",
  },
  {
    key: "pushbullet",
    label: "Pushbullet",
    placeholder: "pushbullet://api-token/device/#channel/email",
    docsUrl: "https://shoutrrr.nickfedor.com/latest/services/push/pushbullet/",
  },
  {
    key: "bark",
    label: "Bark",
    placeholder: "bark://devicekey@host",
    docsUrl: "https://shoutrrr.nickfedor.com/latest/services/push/bark/",
  },
  {
    key: "email",
    label: "Email (SMTP)",
    placeholder: "smtp://username:password@host:port/?from=fromAddress&to=recipient1",
    docsUrl: "https://shoutrrr.nickfedor.com/latest/services/email/smtp/",
  },
  {
    key: "googlechat",
    label: "Google Chat",
    placeholder: "googlechat://chat.googleapis.com/v1/spaces/FOO/messages?key=bar&token=baz",
    docsUrl: "https://shoutrrr.nickfedor.com/latest/services/chat/googlechat/",
  },
  {
    key: "mattermost",
    label: "Mattermost",
    placeholder: "mattermost://username@mattermost-host/token/channel",
    docsUrl: "https://shoutrrr.nickfedor.com/latest/services/chat/mattermost/",
  },
  {
    key: "rocketchat",
    label: "Rocket.Chat",
    placeholder: "rocketchat://username@rocketchat-host/token/channel",
    docsUrl: "https://shoutrrr.nickfedor.com/latest/services/chat/rocketchat/",
  },
  {
    key: "teams",
    label: "Microsoft Teams",
    placeholder: "teams://group@tenant/altId/groupOwner?host=organization.webhook.office.com",
    docsUrl: "https://shoutrrr.nickfedor.com/latest/services/chat/teams/",
  },
  {
    key: "zulip",
    label: "Zulip",
    placeholder: "zulip://bot-mail:bot-key@zulip-domain/?stream=name-or-id&topic=name",
    docsUrl: "https://shoutrrr.nickfedor.com/latest/services/chat/zulip/",
  },
  {
    key: "ifttt",
    label: "IFTTT",
    placeholder: "ifttt://key/?events=event1&value1=value1",
    docsUrl: "https://shoutrrr.nickfedor.com/latest/services/push/ifttt/",
  },
  {
    key: "join",
    label: "Join",
    placeholder: "join://shoutrrr:api-key@join/?devices=device1",
    docsUrl: "https://shoutrrr.nickfedor.com/latest/services/push/join/",
  },
  {
    key: "opsgenie",
    label: "OpsGenie",
    placeholder: "opsgenie://host/token?responders=responder1",
    docsUrl: "https://shoutrrr.nickfedor.com/latest/services/incident/opsgenie/",
  },
  {
    key: "generic",
    label: "Generic Webhook",
    placeholder: "generic://example.com?template=json",
    docsUrl: "https://shoutrrr.nickfedor.com/latest/services/specialized/generic/",
  },
  {
    key: "custom",
    label: "Custom HTTP(S)",
    placeholder: "https://example.com/webhook",
    docsUrl: "",
  },
];

/** The provider a shoutrrr address belongs to (a plain http(s) URL is "custom"), or "" when unknown. */
export function detectShoutrrrProvider(url: string): string {
  if (!url) return "";
  const lower = url.trim().toLowerCase();
  for (const provider of SHOUTRRR_PROVIDERS) {
    if (provider.key === "custom") {
      if (lower.startsWith("http://") || lower.startsWith("https://")) return provider.key;
      continue;
    }
    if (lower.startsWith(`${provider.key}://`) || lower.startsWith(`${provider.key}+`)) {
      return provider.key;
    }
  }
  return "";
}

/** Drops an accidental http(s) scheme inside a shoutrrr URL (gotify://https://host/token). */
export function normalizeShoutrrrUrl(url: string): string {
  return url.replace(/^([a-z][a-z0-9+.-]*):\/\/(https?:\/\/)/i, "$1://");
}

export type ShoutrrrUrlProblem = "required" | "invalid" | "invalidProvider" | null;

/**
 * Whether the (possibly comma-separated) field value matches the provider picked above,
 * as in FinApp: every target must carry the provider's prefix — or be a plain http(s)
 * webhook. With no provider picked there is nothing to check the shape against.
 */
export function shoutrrrUrlProblem(providerKey: string, value: string): ShoutrrrUrlProblem {
  const targets = splitShoutrrrTargets(value).map((target) =>
    normalizeShoutrrrUrl(target).toLowerCase(),
  );
  if (targets.length === 0) return null;
  if (!providerKey) return "required";
  const isHttp = (target: string) => target.startsWith("http://") || target.startsWith("https://");
  if (providerKey === "custom") {
    return targets.every(isHttp) ? null : "invalid";
  }
  const prefix = providerKey.toLowerCase();
  const matches = targets.every(
    (target) =>
      target.startsWith(`${prefix}://`) || target.startsWith(`${prefix}+`) || isHttp(target),
  );
  return matches ? null : "invalidProvider";
}

/**
 * The companion switch inside the same stored prefs: whether "entity unavailable"
 * notifications may come from every Home Assistant entity, or only from entities the user
 * actually put on pages as widgets (the default). Absent means added-only.
 */
export const HA_UNAVAILABLE_ALL_KEY = "ha_unavailable_all";

/** The full switchboard for the profile UI: every known type, defaulting to on. */
export function resolveNotificationPrefs(prefs: NotificationPrefs): NotificationPrefs {
  const out: NotificationPrefs = {};
  for (const entry of NOTIFICATION_SOURCES) out[entry.type] = prefs[entry.type] !== false;
  out[HA_UNAVAILABLE_ALL_KEY] = prefs[HA_UNAVAILABLE_ALL_KEY] === true;
  return out;
}
