import { z } from "zod";

/** Supported MVP widget types. */
export const WIDGET_TYPES = [
  "link",
  "note",
  "clock",
  "status",
  "api",
  "infra",
  "container",
  "birthdays",
  "familee",
  "system",
] as const;
export type WidgetType = (typeof WIDGET_TYPES)[number];

export function isWidgetType(value: unknown): value is WidgetType {
  return typeof value === "string" && (WIDGET_TYPES as readonly string[]).includes(value);
}

/** The host metrics the "System" widget can show, in the order they are laid out. */
export const SYSTEM_METRICS = ["cpu", "memory", "disk", "load", "uptime"] as const;
export type SystemMetric = (typeof SYSTEM_METRICS)[number];

const httpUrl = z
  .string()
  .url("Некорректный URL")
  .refine((u) => /^https?:\/\//i.test(u), "Разрешены только http/https");

export const configSchemas = {
  link: z.object({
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
    view: z.enum(["cards", "list"]).default("cards"),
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
    items: z
      .array(
        z.object({
          url: httpUrl,
          label: z.string().trim().max(120).optional(),
        }),
      )
      .max(20)
      .default([]),
    method: z.enum(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]).optional(),
    expectStatus: z.number().int().min(100).max(599).optional(),
  }),
  api: z.object({
    url: httpUrl,
    connectionId: z.string().trim().min(1).optional(),
    method: z.enum(["GET", "POST"]).optional(),
    body: z.string().max(4000).optional(),
    label: z.string().trim().max(120).optional(),
  }),
  infra: z.object({
    connectionId: z.string().trim().min(1).optional(),
    path: z.string().trim().max(200).optional(),
    label: z.string().trim().max(120).optional(),
    method: z.enum(["GET", "HEAD"]).optional(),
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
  birthdays: z.object({
    url: httpUrl,
    days: z.number().int().min(1).max(365).optional(),
    title: z.string().trim().max(120).optional(),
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
  })
  .refine((d) => d.config !== undefined || d.layout !== undefined, {
    message: "Нет полей для обновления",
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
      return { items: [], method: "GET", expectStatus: 200 };
    case "api":
      return { url: "", method: "GET" };
    case "infra":
      return { path: "/", method: "GET", expectStatus: 200 };
    case "container":
      return { mode: "single", resources: "numbers", items: [] };
    case "birthdays":
      return { url: "" };
    case "system":
      return { resources: "numbers", metrics: [...SYSTEM_METRICS] };
    case "familee":
      return { connectionId: "", days: 14 };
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
