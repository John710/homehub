import { z } from "zod";
import { DOCKER_ID_RE } from "@/lib/docker-id";
import { UPTIME_MAX_INTERVAL, UPTIME_MAX_RETRIES } from "@/lib/uptime";

/** Supported MVP widget types. */
export const WIDGET_TYPES = [
  "link",
  "note",
  "note-add",
  "checklist",
  "clock",
  "status",
  "container",
  "familee",
  "homeassistant-switch",
  "homeassistant-sensor",
  "homeassistant-list",
  "homeassistant-icons",
  "homeassistant-camera",
  "weather",
  "finapp-balance",
  "finapp-accounts",
  "finapp-month",
  "finapp-categories",
  "finapp-budgets",
  "finapp-debts",
  "finapp-upcoming",
  "finapp-add",
  "system",
  "proxmox",
  "openwrt",
  "3x-ui",
  "3x-ui-stats",
  "immich",
  "forkop",
  "proxmox-node",
  "proxmox-guest",
  "proxmox-storage",
  "proxmox-tasks",
  "proxmox-backups",
  "proxmox-info",
  "proxmox-rrd",
  "proxmox-replication",
  "proxmox-ha",
  "proxmox-network",
  "speedtest",
  "traefik",
  "crowdsec",
  "databasus",
  "zerobyte",
  "adguard",
] as const;
export type WidgetType = (typeof WIDGET_TYPES)[number];

export function isWidgetType(value: unknown): value is WidgetType {
  return typeof value === "string" && (WIDGET_TYPES as readonly string[]).includes(value);
}

/** Integration widgets that can render without their own saved dashboard card. */
export const CONTAINER_WIDGET_TYPES = [
  "note",
  "note-add",
  "familee",
  "finapp-balance",
  "finapp-accounts",
  "finapp-month",
  "finapp-categories",
  "finapp-budgets",
  "finapp-debts",
  "finapp-upcoming",
  "finapp-add",
  "homeassistant-switch",
  "homeassistant-sensor",
  "homeassistant-list",
  "homeassistant-icons",
  "homeassistant-camera",
  "proxmox",
  "proxmox-node",
  "proxmox-guest",
  "proxmox-storage",
  "proxmox-tasks",
  "proxmox-backups",
  "proxmox-info",
  "proxmox-rrd",
  "proxmox-replication",
  "proxmox-ha",
  "proxmox-network",
  "openwrt",
  "3x-ui",
  "3x-ui-stats",
  "immich",
  "forkop",
  "speedtest",
  "traefik",
  "crowdsec",
  "databasus",
  "zerobyte",
  "adguard",
] as const satisfies readonly WidgetType[];

export type ContainerWidgetType = (typeof CONTAINER_WIDGET_TYPES)[number];
export const MAX_CONTAINER_WIDGETS = 4;
const embeddedWidgetsSchema = z
  .array(
    z.object({
      id: z.string().min(1).max(64),
      type: z.enum(CONTAINER_WIDGET_TYPES),
      config: z.record(z.string(), z.unknown()),
    }),
  )
  .max(MAX_CONTAINER_WIDGETS)
  .refine((widgets) => new Set(widgets.map(({ id }) => id)).size === widgets.length);

export function readContainerWidgets(config: Record<string, unknown>) {
  if (config.mode === "grid") return [];
  const parsed = embeddedWidgetsSchema.safeParse(config.embeddedWidgets);
  return parsed.success ? parsed.data : [];
}

/** The host metrics the "System" widget can show, in the order they are laid out. */
export const SYSTEM_METRICS = [
  "cpu",
  "memory",
  "disk",
  "load",
  "uptime",
  "network",
  "temp",
] as const;
export type SystemMetric = (typeof SYSTEM_METRICS)[number];

/** The finapp blocks, in the order the standalone widgets offer them. */
export const FINAPP_METRICS = [
  "balance",
  "accounts",
  "month",
  "categories",
  "budgets",
  "debts",
  "upcoming",
] as const;
export type FinappMetric = (typeof FINAPP_METRICS)[number];

/** The standalone finapp widget types, in the order the picker offers them inside the group. */
export const FINAPP_WIDGET_TYPES = [
  "finapp-balance",
  "finapp-accounts",
  "finapp-month",
  "finapp-categories",
  "finapp-budgets",
  "finapp-debts",
  "finapp-upcoming",
  "finapp-add",
] as const;

/** The standalone Home Assistant widget types, in the order the picker offers them inside the group. */
export const HOMEASSISTANT_WIDGET_TYPES = [
  "homeassistant-switch",
  "homeassistant-sensor",
  "homeassistant-list",
  "homeassistant-icons",
  "homeassistant-camera",
] as const;

/**
 * Widget types grouped under one card in the "add widget" picker, by project: the card opens a
 * second picker with the group's own widgets. The group id names the group in the translations
 * (`widgetType.finapp`, `widgetType.homeassistant`).
 */
/** The 3x-ui widgets, grouped under one picker card: the panel snapshot and the traffic charts. */
export const THREE_XUI_WIDGET_TYPES = ["3x-ui", "3x-ui-stats"] as const;

/** The OpenWrt widgets, grouped under one picker card: the router itself and Forkop. */
export const OPENWRT_WIDGET_TYPES = ["openwrt", "forkop"] as const;

/** Every Proxmox widget, grouped under one picker card (the cluster overview first). */
export const PROXMOX_WIDGET_TYPES = [
  "proxmox",
  "proxmox-node",
  "proxmox-guest",
  "proxmox-storage",
  "proxmox-tasks",
  "proxmox-backups",
  "proxmox-info",
  "proxmox-rrd",
  "proxmox-replication",
  "proxmox-ha",
  "proxmox-network",
] as const;

export const WIDGET_GROUPS = [
  { id: "notes", types: ["note", "note-add"] },
  { id: "finapp", types: FINAPP_WIDGET_TYPES },
  { id: "homeassistant", types: HOMEASSISTANT_WIDGET_TYPES },
  { id: "three-x-ui", types: THREE_XUI_WIDGET_TYPES },
  { id: "openwrt-devices", types: OPENWRT_WIDGET_TYPES },
  { id: "proxmox-group", types: PROXMOX_WIDGET_TYPES },
] as const;
export type WidgetGroup = (typeof WIDGET_GROUPS)[number];

/**
 * The config of one standalone finapp block widget (balance, month, …) and of the
 * add-a-transaction widget: just the connection and an optional caption, as in "familee".
 */
const finappBlockConfig = z.object({
  connectionId: z.string().trim().max(64).optional(),
  title: z.string().trim().max(120).optional(),
  /** The caption above the block: shown unless the owner turned it off (absent means shown). */
  showTitle: z.boolean().optional(),
});

/**
 * The shared fields of the standalone Home Assistant widgets: the connection, an optional caption
 * and its toggle. What differs is the entity choice — one device to control or read, a camera,
 * or a list of devices — and (for sensors) numbers or a chart.
 */
const haWidgetBase = {
  connectionId: z.string().trim().max(64).optional(),
  title: z.string().trim().max(120).optional(),
  /** The caption above the widget: shown unless the owner turned it off (absent means shown). */
  showTitle: z.boolean().optional(),
};
const haEntityId = z.string().trim().max(255).optional();
const haEntities = z.array(z.string().trim().max(255)).max(200).default([]);

const httpUrl = z
  .string()
  .url("Invalid URL")
  .refine((u) => /^https?:\/\//i.test(u), "Only http/https URLs are allowed");

export const configSchemas = {
  link: z.object({
    /** A caption above the buttons, with the mark of the project, as in the familee widget. */
    title: z.string().trim().max(120).optional(),
    /** The caption above the buttons: shown unless the owner turned it off (absent means shown). */
    showTitle: z.boolean().optional(),
    links: z
      .array(
        z.object({
          url: httpUrl,
          title: z.string().trim().max(120).optional(),
          icon: z.string().trim().max(64).optional(),
          /** A subheading grouping this link with the ones that share it (absent = ungrouped). */
          group: z.string().trim().max(120).optional(),
          /** This link's own availability dot: set to show/hide it, absent inherits the widget's. */
          showStatus: z.boolean().optional(),
        }),
      )
      .min(1)
      .max(30),
    /** cards: a wide tile per link · list: rows · icons: square tiles in a grid, as "Containers". */
    view: z.enum(["cards", "list", "icons"]).default("cards"),
    /** A small availability dot per link (checked through the proxy, like the status widget). */
    showStatus: z.boolean().optional(),
  }),
  /** One Anchor note by id — the content lives in Anchor, not in the config. */
  note: z.object({
    connectionId: z.string().trim().max(64).optional(),
    noteId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
  }),
  /** Creates a note in Anchor from a small in-widget form. */
  "note-add": z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
  }),
  checklist: z.object({
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
    items: z
      .array(
        z.object({
          text: z.string().trim().max(300),
          done: z.boolean().default(false),
        }),
      )
      .max(100)
      .default([]),
  }),
  clock: z.object({
    /** The city name as chosen in the editor (in the owner's language); the zone above does the math. */
    place: z.string().trim().max(160).optional(),
    tz: z.string().trim().max(64).optional(),
    format: z.enum(["24", "12"]).optional(),
    view: z.enum(["digital", "analog"]).optional(),
    /** The analog dial: minimal, classic numerals, sport with a seconds ring, or 24-hour. */
    face: z.enum(["minimal", "classic", "sport", "military", "casio"]).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
  }),
  status: z.object({
    /** checks: a list of addresses · service: one service through a connection · response: raw. */
    mode: z.enum(["checks", "service", "response"]).default("checks"),
    /** checks: the addresses to watch. */
    items: z
      .array(
        z.object({
          url: httpUrl,
          label: z.string().trim().max(120).optional(),
          intervalMinutes: z.number().int().min(1).max(UPTIME_MAX_INTERVAL).optional(),
          retries: z.number().int().min(0).max(UPTIME_MAX_RETRIES).optional(),
          paused: z.boolean().optional(),
        }),
      )
      .max(20)
      .default([]),
    /** service: the connection and the path to check. */
    connectionId: z.string().trim().max(64).optional(),
    path: z.string().trim().max(200).optional(),
    /** response: the request whose answer is shown. */
    url: httpUrl.optional(),
    body: z.string().max(4000).optional(),
    label: z.string().trim().max(120).optional(),
    method: z.enum(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]).optional(),
    expectStatus: z.number().int().min(100).max(599).optional(),
    /** response: the JSON path whose value is shown (dot notation, e.g. "data.temp"); empty = raw. */
    jsonPath: z.string().trim().max(200).optional(),
    /** The caption above the widget (the "label" above keeps its per-mode meaning). */
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
  }),
  container: z.object({
    connectionId: z.string().trim().min(1).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
    mode: z.enum(["single", "grid"]).default("single"),
    embeddedWidgets: embeddedWidgetsSchema.optional(),
    resources: z.enum(["numbers", "charts"]).default("numbers"),
    items: z
      .array(
        z.object({
          id: z.string().trim().regex(DOCKER_ID_RE),
          name: z.string().trim().max(120).optional(),
          description: z.string().trim().max(300).optional(),
          icon: z.string().trim().max(400).optional(),
          url: z.string().trim().max(2000).optional(),
        }),
      )
      .max(50)
      .default([]),
  }),
  system: z.object({
    resources: z.enum(["numbers", "charts"]).default("numbers"),
    metrics: z.array(z.enum(SYSTEM_METRICS)).default([...SYSTEM_METRICS]),
    /** The host to show: empty is the local host, otherwise an agent connection id. */
    connectionId: z.string().trim().max(64).optional(),
    /** Several hosts to show stacked, each entry a connection id ("" is the local host). */
    connectionIds: z.array(z.string().trim().max(64)).max(10).default([]),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
  }),
  familee: z.object({
    connectionId: z.string().trim().min(1).optional(),
    days: z.number().int().min(1).max(365).optional(),
    title: z.string().trim().max(120).optional(),
    /** The caption above the list: shown unless the owner turned it off (absent means shown). */
    showTitle: z.boolean().optional(),
  }),
  /** One control entity, shown large with the controls its domain offers. */
  "homeassistant-switch": z.object({ ...haWidgetBase, entity: haEntityId }),
  /** One sensor, shown large: a number, or a chart of its history. */
  "homeassistant-sensor": z.object({
    ...haWidgetBase,
    entity: haEntityId,
    resources: z.enum(["numbers", "charts"]).default("numbers"),
  }),
  /** Several entities as rows; sensors may carry a mini-chart, rows may group by domain kind. */
  "homeassistant-list": z.object({
    ...haWidgetBase,
    entities: haEntities,
    resources: z.enum(["numbers", "charts"]).default("numbers"),
    groupByDomain: z.boolean().optional(),
  }),
  /** Several entities as tiles, tinted by their state; sensors may carry a mini-chart. */
  "homeassistant-icons": z.object({
    ...haWidgetBase,
    entities: haEntities,
    resources: z.enum(["numbers", "charts"]).default("numbers"),
    groupByDomain: z.boolean().optional(),
  }),
  /** One camera's snapshot, refreshed on a timer. */
  "homeassistant-camera": z.object({ ...haWidgetBase, entity: haEntityId }),
  weather: z.object({
    /** Open-Meteo by coordinates, or a Home Assistant weather entity. */
    source: z.enum(["openmeteo", "homeassistant"]).default("openmeteo"),
    /** large: the reading, the details and the forecast · small: today only, for a small card. */
    view: z.enum(["large", "small"]).default("large"),
    place: z.string().trim().max(120).optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    connectionId: z.string().trim().max(64).optional(),
    entityId: z.string().trim().max(255).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
    /** The temperature unit to display: Celsius or Fahrenheit (wind follows it). */
    unit: z.enum(["c", "f"]).default("c"),
  }),
  "finapp-balance": finappBlockConfig,
  "finapp-accounts": finappBlockConfig,
  "finapp-month": finappBlockConfig,
  "finapp-categories": finappBlockConfig,
  "finapp-budgets": finappBlockConfig,
  "finapp-debts": finappBlockConfig,
  "finapp-upcoming": finappBlockConfig,
  "finapp-add": finappBlockConfig,
  /** Proxmox cluster: nodes with their guests (through a proxmox connection). */
  proxmox: z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
    /** The guests under their nodes; off shows the nodes only. */
    showGuests: z.boolean().optional(),
  }),
  /** OpenWrt router: board line and DHCP leases (through an openwrt connection). */
  openwrt: z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
  }),
  /** 3x-ui panel: server snapshot and inbounds (through a 3x-ui connection). */
  "3x-ui": z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
    /** The inbound list under the server snapshot; off shows the snapshot only. */
    showInbounds: z.boolean().optional(),
  }),
  /** 3x-ui traffic charts: total throughput and connection counts over time. */
  "3x-ui-stats": z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
  }),
  /** Immich: one photo at a time from an album or a person, rotating on a timer. */
  immich: z.object({
    connectionId: z.string().trim().max(64).optional(),
    /** Which Immich collection the photo rotates through. */
    sourceKind: z.enum(["album", "person"]).default("album"),
    /** The album or person id inside the connection. */
    sourceId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
    /** Minutes between photos; 0 keeps the first pick until the owner clicks. */
    rotateMinutes: z.number().int().min(0).max(1440).default(5),
  }),
  /** Forkop on OpenWrt: the sing-box selector's current protocol, delays and switching. */
  forkop: z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
    /** The Clash API port on the router. */
    clashPort: z.number().int().min(1).max(65535).default(9090),
    /** The selector group to drive (StressKVN-out on the owner's router). */
    group: z.string().trim().max(80).default("StressKVN-out"),
  }),
  /** One Proxmox node in detail: cpu/mem/swap/load/uptime/root disk. */
  "proxmox-node": z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
    node: z.string().trim().max(80).optional(),
  }),
  /** One Proxmox guest large: status, usage bars, power actions, snapshots. */
  "proxmox-guest": z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
    node: z.string().trim().max(80).optional(),
    vmid: z.string().trim().max(20).optional(),
    guestKind: z.enum(["vm", "lxc"]).default("vm"),
  }),
  /** Cluster storages with used/total bars. */
  "proxmox-storage": z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
  }),
  /** Recent cluster tasks. */
  "proxmox-tasks": z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
  }),
  /** Backup jobs and their recent runs. */
  "proxmox-backups": z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
  }),
  /** Cluster version, quorum and online nodes. */
  "proxmox-info": z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
  }),
  /** RRD history charts for a node or a guest (cpu/mem/net/disk). */
  "proxmox-rrd": z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
    targetKind: z.enum(["node", "vm", "lxc"]).default("node"),
    node: z.string().trim().max(80).optional(),
    vmid: z.string().trim().max(20).optional(),
    timeframe: z.enum(["day", "week", "month"]).default("day"),
  }),
  /** Replication jobs and their last sync. */
  "proxmox-replication": z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
  }),
  /** HA resources and groups. */
  "proxmox-ha": z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
  }),
  /** One node's network interfaces. */
  "proxmox-network": z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
    node: z.string().trim().max(80).optional(),
  }),
  /** Traefik: routers and services health of the reverse proxy. */
  traefik: z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
  }),
  /** CrowdSec: the current decision set (bans and friends) from the LAPI. */
  crowdsec: z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
  }),
  /** Databasus: databases with their latest logical backups. */
  databasus: z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
  }),
  /** Zerobyte: backup repositories and recent backups. */
  zerobyte: z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
  }),
  /** AdGuard Home: protection status, DNS statistics and recent blocked queries. */
  adguard: z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
  }),
  /** Internet speed via a Speedtest Tracker connection (the tracker runs the tests). */
  speedtest: z.object({
    connectionId: z.string().trim().max(64).optional(),
    title: z.string().trim().max(120).optional(),
    showTitle: z.boolean().optional(),
  }),
} satisfies Record<WidgetType, z.ZodTypeAny>;

/** A widget's layout in the grid (12 columns). */
export const layoutSchema = z.object({
  x: z.number().int().min(0).max(11),
  y: z.number().int().min(0),
  w: z.number().int().min(1).max(12),
  h: z.number().int().min(1).max(20),
});

export const widgetCreateSchema = z.object({
  type: z.enum(WIDGET_TYPES),
  config: z.record(z.string(), z.unknown()).default({}),
  layout: layoutSchema.partial().optional(),
});

export const widgetUpdateSchema = z
  .object({
    config: z.record(z.string(), z.unknown()).optional(),
    layout: layoutSchema.partial().optional(),
    checklistItem: z
      .object({ index: z.number().int().nonnegative(), text: z.string(), done: z.boolean() })
      .optional(),
  })
  .refine(
    (d) => d.config !== undefined || d.layout !== undefined || d.checklistItem !== undefined,
    {
      message: "No fields to update",
    },
  );

export const layoutSaveSchema = z.object({
  items: z.array(layoutSchema.extend({ id: z.string().min(1) })).max(200),
});

/** Validates the config for a specific widget type. */
export function validateWidgetConfig(
  type: WidgetType,
  config: unknown,
): { ok: true; config: Record<string, unknown> } | { ok: false; issues: z.ZodIssue[] } {
  const parsed = configSchemas[type].safeParse(config ?? {});
  if (!parsed.success) return { ok: false, issues: parsed.error.issues };
  const validated = parsed.data as Record<string, unknown>;
  if (type !== "container" || validated.embeddedWidgets === undefined) {
    return { ok: true, config: validated };
  }

  const embeddedWidgets = [];
  for (const [index, entry] of readContainerWidgets(validated).entries()) {
    const child = validateWidgetConfig(entry.type, entry.config);
    if (!child.ok) {
      return {
        ok: false,
        issues: child.issues.map((issue) => ({
          ...issue,
          path: ["embeddedWidgets", index, "config", ...issue.path],
        })),
      };
    }
    embeddedWidgets.push({ ...entry, config: child.config });
  }
  return { ok: true, config: { ...validated, embeddedWidgets } };
}

/** The default widget config for a new element. */
export function defaultWidgetConfig(type: WidgetType): Record<string, unknown> {
  switch (type) {
    case "link":
      return { links: [{ url: "", title: "", icon: "" }], view: "cards", showStatus: false };
    case "note":
      return { connectionId: "", noteId: "", showTitle: true };
    case "checklist":
      return { items: [{ text: "", done: false }], showTitle: true };
    case "clock":
      return { format: "24", view: "digital" };
    case "status":
      return { mode: "checks", items: [], method: "GET", expectStatus: 200 };
    case "container":
      return { mode: "single", resources: "numbers", items: [] };
    case "system":
      return { resources: "numbers", metrics: [...SYSTEM_METRICS] };
    case "familee":
      return { connectionId: "", days: 14, showTitle: true };
    case "homeassistant-switch":
    case "homeassistant-camera":
      return { connectionId: "", entity: "", showTitle: true };
    case "homeassistant-sensor":
      return { connectionId: "", entity: "", resources: "numbers", showTitle: true };
    case "homeassistant-list":
      return { connectionId: "", entities: [], resources: "numbers", showTitle: true };
    case "homeassistant-icons":
      return { connectionId: "", entities: [], resources: "numbers", showTitle: true };
    case "weather":
      return { source: "openmeteo", view: "large" };
    case "finapp-balance":
    case "finapp-accounts":
    case "finapp-month":
    case "finapp-categories":
    case "finapp-budgets":
    case "finapp-debts":
    case "finapp-upcoming":
    case "finapp-add":
      return { connectionId: "", showTitle: true };
    case "proxmox":
      return { connectionId: "", showTitle: true, showGuests: true };
    case "openwrt":
      return { connectionId: "", showTitle: true };
    case "3x-ui":
      return { connectionId: "", showTitle: true, showInbounds: true };
    case "3x-ui-stats":
      return { connectionId: "", showTitle: true };
    case "immich":
      return {
        connectionId: "",
        sourceKind: "album",
        sourceId: "",
        showTitle: true,
        rotateMinutes: 5,
      };
    case "forkop":
      return { connectionId: "", showTitle: true, clashPort: 9090, group: "StressKVN-out" };
    case "proxmox-node":
    case "proxmox-network":
      return { connectionId: "", showTitle: true, node: "" };
    case "proxmox-guest":
      return { connectionId: "", showTitle: true, node: "", vmid: "", guestKind: "vm" };
    case "proxmox-storage":
    case "proxmox-tasks":
    case "proxmox-backups":
    case "proxmox-info":
    case "proxmox-replication":
    case "proxmox-ha":
      return { connectionId: "", showTitle: true };
    case "proxmox-rrd":
      return {
        connectionId: "",
        showTitle: true,
        targetKind: "node",
        node: "",
        vmid: "",
        timeframe: "day",
      };
    case "speedtest":
      return { connectionId: "", showTitle: true };
    case "traefik":
    case "crowdsec":
    case "databasus":
    case "zerobyte":
    case "adguard":
    case "note-add":
      return { connectionId: "", showTitle: true };
  }
}

/** A widget in the client-side shape. */
export interface WidgetData {
  id: string;
  type: WidgetType;
  providerId: string | null;
  config: Record<string, unknown>;
  layout: { x: number; y: number; w: number; h: number };
}
