import { z } from "zod";

/** Supported MVP widget types. */
export const WIDGET_TYPES = [
  "link",
  "note",
  "clock",
  "status",
  "container",
  "familee",
  "homeassistant",
  "weather",
  "finapp",
  "finapp-balance",
  "finapp-month",
  "finapp-categories",
  "finapp-budgets",
  "finapp-debts",
  "finapp-upcoming",
  "finapp-add",
  "system",
] as const;
export type WidgetType = (typeof WIDGET_TYPES)[number];

export function isWidgetType(value: unknown): value is WidgetType {
  return typeof value === "string" && (WIDGET_TYPES as readonly string[]).includes(value);
}

/** The host metrics the "System" widget can show, in the order they are laid out. */
export const SYSTEM_METRICS = ["cpu", "memory", "disk", "load", "uptime"] as const;
export type SystemMetric = (typeof SYSTEM_METRICS)[number];

/** The blocks the "finapp" widget can show, in the order they are laid out. */
export const FINAPP_METRICS = [
  "balance",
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
  "finapp-month",
  "finapp-categories",
  "finapp-budgets",
  "finapp-debts",
  "finapp-upcoming",
  "finapp-add",
] as const;

/**
 * Widget types grouped under one card in the "add widget" picker, by project: the card opens a
 * second picker with the group's own widgets. The group id is also a widget type ("finapp", the
 * combined widget) whose translations name the group.
 */
export const WIDGET_GROUPS = [{ id: "finapp", types: FINAPP_WIDGET_TYPES }] as const;
export type WidgetGroup = (typeof WIDGET_GROUPS)[number];

/**
 * The config of one standalone finapp block widget (balance, month, …) and of the
 * add-a-transaction widget: just the connection and an optional caption, as in "familee".
 * The combined "finapp" widget above keeps its blocks choice for the pages already built.
 */
const finappBlockConfig = z.object({
  connectionId: z.string().trim().max(64).optional(),
  title: z.string().trim().max(120).optional(),
  /** The caption above the block: shown unless the owner turned it off (absent means shown). */
  showTitle: z.boolean().optional(),
});

const httpUrl = z
  .string()
  .url("Invalid URL")
  .refine((u) => /^https?:\/\//i.test(u), "Only http/https URLs are allowed");

export const configSchemas = {
  link: z.object({
    /** A caption above the buttons, with the mark of the project, as in the familee widget. */
    title: z.string().trim().max(120).optional(),
    links: z
      .array(
        z.object({
          url: httpUrl,
          title: z.string().trim().max(120).optional(),
          icon: z.string().trim().max(64).optional(),
        }),
      )
      .min(1)
      .max(30),
    /** cards: a wide tile per link · list: rows · icons: square tiles in a grid, as "Containers". */
    view: z.enum(["cards", "list", "icons"]).default("cards"),
  }),
  note: z.object({
    text: z.string().max(4000),
  }),
  clock: z.object({
    tz: z.string().trim().max(64).optional(),
    format: z.enum(["24", "12"]).optional(),
    view: z.enum(["digital", "analog"]).optional(),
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
  }),
  container: z.object({
    connectionId: z.string().trim().min(1).optional(),
    mode: z.enum(["single", "grid"]).default("single"),
    resources: z.enum(["numbers", "charts"]).default("numbers"),
    items: z
      .array(
        z.object({
          id: z.string().trim().min(1).max(200),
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
  }),
  familee: z.object({
    connectionId: z.string().trim().min(1).optional(),
    days: z.number().int().min(1).max(365).optional(),
    title: z.string().trim().max(120).optional(),
    /** The caption above the list: shown unless the owner turned it off (absent means shown). */
    showTitle: z.boolean().optional(),
  }),
  homeassistant: z.object({
    connectionId: z.string().trim().max(64).optional(),
    /** The entity ids to show (light.kitchen, sensor.temperature, ...). */
    entities: z.array(z.string().trim().max(255)).max(200).default([]),
    /** single: one entity, shown large · list: several rows · icons: tiles, as "Containers". */
    mode: z.enum(["single", "list", "icons"]).default("single"),
    /** single + a sensor: a large number, or a chart of its history. */
    resources: z.enum(["numbers", "charts"]).default("numbers"),
    title: z.string().trim().max(120).optional(),
    /** The caption above the entities: shown unless the owner turned it off (absent means shown). */
    showTitle: z.boolean().optional(),
  }),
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
  }),
  finapp: z.object({
    connectionId: z.string().trim().max(64).optional(),
    /** summary: the chosen blocks · add: a small form that creates a transaction. */
    mode: z.enum(["summary", "add"]).default("summary"),
    metrics: z
      .array(z.enum(FINAPP_METRICS))
      .default(["balance", "month", "categories", "budgets", "debts", "upcoming"]),
    title: z.string().trim().max(120).optional(),
    /** The caption above the blocks: shown unless the owner turned it off (absent means shown). */
    showTitle: z.boolean().optional(),
  }),
  "finapp-balance": finappBlockConfig,
  "finapp-month": finappBlockConfig,
  "finapp-categories": finappBlockConfig,
  "finapp-budgets": finappBlockConfig,
  "finapp-debts": finappBlockConfig,
  "finapp-upcoming": finappBlockConfig,
  "finapp-add": finappBlockConfig,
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
  })
  .refine((d) => d.config !== undefined || d.layout !== undefined, {
    message: "No fields to update",
  });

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
  return { ok: true, config: parsed.data as Record<string, unknown> };
}

/** The default widget config for a new element. */
export function defaultWidgetConfig(type: WidgetType): Record<string, unknown> {
  switch (type) {
    case "link":
      return { links: [{ url: "", title: "", icon: "" }], view: "cards" };
    case "note":
      return { text: "" };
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
    case "homeassistant":
      return {
        connectionId: "",
        entities: [],
        mode: "single",
        resources: "numbers",
        showTitle: true,
      };
    case "weather":
      return { source: "openmeteo", view: "large" };
    case "finapp":
      return { connectionId: "", mode: "summary", metrics: [...FINAPP_METRICS], showTitle: true };
    case "finapp-balance":
    case "finapp-month":
    case "finapp-categories":
    case "finapp-budgets":
    case "finapp-debts":
    case "finapp-upcoming":
    case "finapp-add":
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
