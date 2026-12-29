import { z } from "zod";
import { haEntityLabelsSchema } from "@/lib/homeassistant";
import { guessIconRef } from "@/lib/selfhst";

export const CONTAINER_SERVICE_LIMIT = 4;
const connectionId = z.string().trim().min(1).max(64);
export const CONTAINER_SERVICE_FIELDS = {
  immich: ["users", "photos", "videos", "storage"],
  adguard: ["queries", "blocked", "blockedPercent", "avgTime"],
  traefik: ["routers", "services", "routersError"],
  crowdsec: ["decisions", "blockedAddresses"],
  databasus: ["databases", "completed", "failed"],
  zerobyte: ["repositories", "completed", "failed"],
  "speedtest-tracker": ["download", "upload", "ping"],
} as const;
export type ContainerMetricProvider = keyof typeof CONTAINER_SERVICE_FIELDS;
export type ContainerServiceProvider = ContainerMetricProvider | "homeassistant";
const metricsProvider = z.enum(Object.keys(CONTAINER_SERVICE_FIELDS) as ContainerMetricProvider[]);
const entityIds = z
  .array(
    z
      .string()
      .trim()
      .regex(/^[a-z0-9_]+\.[a-z0-9_]+$/)
      .max(255),
  )
  .max(CONTAINER_SERVICE_LIMIT)
  .refine((ids) => new Set(ids).size === ids.length);

export const containerServiceSchema = z
  .discriminatedUnion("provider", [
    z.object({
      provider: metricsProvider,
      connectionId,
      fields: z.array(z.string()).max(CONTAINER_SERVICE_LIMIT).optional(),
    }),
    z.object({
      provider: z.literal("homeassistant"),
      connectionId,
      entityIds,
      entityLabels: haEntityLabelsSchema.optional(),
    }),
  ])
  .refine(
    (service) => {
      if (service.provider === "homeassistant" || service.fields === undefined) return true;
      const available: readonly string[] = CONTAINER_SERVICE_FIELDS[service.provider];
      return (
        new Set(service.fields).size === service.fields.length &&
        service.fields.every((field) => available.includes(field))
      );
    },
    { path: ["fields"], message: "Invalid fields for this container service" },
  );

export type ContainerService = z.infer<typeof containerServiceSchema>;

/** Match the running image, independent of the container's display name. */
export function detectContainerService(image: string): ContainerServiceProvider | undefined {
  const name = guessIconRef(image);
  if (!name) return undefined;
  if (name === "immich" || name === "immich-server") return "immich";
  if (/^(?:[a-z0-9]+-)*home-?assistant$/.test(name)) return "homeassistant";
  if (name === "adguardhome" || name === "adguard-home") return "adguard";
  if (Object.hasOwn(CONTAINER_SERVICE_FIELDS, name)) return name as ContainerMetricProvider;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function readLegacyContainerService(
  entries: unknown,
  provider: ContainerServiceProvider,
): ContainerService | undefined {
  if (!Array.isArray(entries)) return undefined;
  let id: string | undefined;
  const ids = new Set<string>();
  for (const raw of entries) {
    const { type, config } = record(raw);
    if (
      provider === "homeassistant"
        ? typeof type !== "string" || !type.startsWith("homeassistant-")
        : type !== (provider === "speedtest-tracker" ? "speedtest" : provider)
    )
      continue;
    const entry = record(config);
    if (
      typeof entry.connectionId !== "string" ||
      !entry.connectionId ||
      (id && id !== entry.connectionId)
    )
      continue;
    id = entry.connectionId;
    for (const value of [entry.entity, ...(Array.isArray(entry.entities) ? entry.entities : [])]) {
      if (
        typeof value === "string" &&
        /^[a-z0-9_]+\.[a-z0-9_]+$/.test(value) &&
        value.length <= 255
      ) {
        ids.add(value);
      }
    }
  }
  if (!id) return undefined;
  const parsed = containerServiceSchema.safeParse({
    provider,
    connectionId: id,
    entityIds: [...ids].slice(0, CONTAINER_SERVICE_LIMIT),
  });
  return parsed.success ? parsed.data : undefined;
}

export function readContainerService(
  config: Record<string, unknown>,
  provider: ContainerServiceProvider,
): ContainerService | undefined {
  if (config.mode === "grid") return undefined;
  if (config.service === undefined)
    return readLegacyContainerService(config.embeddedWidgets, provider);
  const parsed = containerServiceSchema.safeParse(config.service);
  return parsed.success && parsed.data.provider === provider ? parsed.data : undefined;
}
