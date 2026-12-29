/** Widget editor serialization, shared by every widget family without React or DOM state. */
import { parseUptimeItems } from "@/lib/uptime";
import { SYSTEM_METRICS, type WidgetType } from "@/lib/widgets";

export interface ContainerRow {
  id: string;
  name: string;
  description: string;
  icon: string;
  url: string;
  image?: string;
}

function parseFormJson(value: string | undefined): unknown {
  try {
    return JSON.parse(value || "null");
  } catch {
    return null;
  }
}

export interface StatusRow {
  id: string;
  url: string;
  label: string;
  intervalMinutes?: string;
  retries?: string;
  paused?: boolean;
}

/** Link row identifier. `crypto.randomUUID` is unavailable over HTTP (not a secure context). */
export function editorRowId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Appends a scheme to the URL if missing; an empty value stays empty. */
function normalizeUrl(value: string): string {
  const url = value.trim();
  if (url === "") return "";
  if (/^https?:\/\//i.test(url)) return url;
  return `https://${url}`;
}

export function initialForm(
  type: WidgetType,
  config: Record<string, unknown>,
): Record<string, string> {
  const get = (key: string) => {
    const value = config[key];
    return value === undefined || value === null ? "" : String(value);
  };
  switch (type) {
    case "link":
      return {
        view: get("view") || "cards",
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
        showStatus: config.showStatus === true ? "true" : "false",
        links: JSON.stringify(
          (Array.isArray(config.links) ? config.links : []).map((l) => {
            const item = (l ?? {}) as {
              url?: unknown;
              title?: unknown;
              icon?: unknown;
              group?: unknown;
              showStatus?: unknown;
            };
            return {
              id: editorRowId(),
              url: item.url ? String(item.url) : "",
              title: item.title ? String(item.title) : "",
              icon: item.icon ? String(item.icon) : "",
              group: item.group ? String(item.group) : "",
              showStatus:
                item.showStatus === true ? "true" : item.showStatus === false ? "false" : "inherit",
            };
          }),
        ),
      };
    case "note":
      return {
        connectionId: get("connectionId"),
        noteId: get("noteId"),
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    case "checklist":
      return {
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
        items: JSON.stringify(
          (Array.isArray(config.items) ? config.items : []).map((it) => {
            const item = (it ?? {}) as { text?: unknown; done?: unknown };
            return {
              id: editorRowId(),
              text: item.text ? String(item.text) : "",
              done: item.done === true,
            };
          }),
        ),
      };
    case "clock":
      return {
        place: get("place"),
        tz: get("tz"),
        format: get("format") || "24",
        view: get("view") || "digital",
        face: get("face") || "minimal",
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    case "status": {
      const rows: StatusRow[] = parseUptimeItems(config).map((item) => ({
        id: editorRowId(),
        url: item.url,
        label: item.label ?? "",
        intervalMinutes: item.intervalMinutes?.toString(),
        retries: item.retries?.toString(),
        paused: item.paused,
      }));
      return {
        mode: get("mode") || "checks",
        items: JSON.stringify(rows),
        connectionId: get("connectionId"),
        path: get("path") || "/",
        url: get("url"),
        body: get("body"),
        label: get("label"),
        method: get("method") || "GET",
        expectStatus: get("expectStatus") || "200",
        jsonPath: get("jsonPath"),
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    }
    case "container":
      return {
        connectionId: get("connectionId"),
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
        mode: get("mode") || "single",
        resources: get("resources") || "numbers",
        service: JSON.stringify(config.service ?? null),
        legacyServices: JSON.stringify(config.embeddedWidgets ?? []),
        items: JSON.stringify(
          (Array.isArray(config.items) ? config.items : []).map((it) => {
            const item = (it ?? {}) as {
              id?: unknown;
              name?: unknown;
              description?: unknown;
              icon?: unknown;
              url?: unknown;
            };
            return {
              id: item.id ? String(item.id) : "",
              name: item.name ? String(item.name) : "",
              description: item.description ? String(item.description) : "",
              icon: item.icon ? String(item.icon) : "",
              url: item.url ? String(item.url) : "",
            };
          }),
        ),
      };
    case "system": {
      const hostIds = (
        Array.isArray(config.connectionIds) && config.connectionIds.length > 0
          ? config.connectionIds
          : [typeof config.connectionId === "string" ? config.connectionId : ""]
      ).map((id) => (id === "" ? "local" : String(id)));
      return {
        resources: get("resources") || "numbers",
        metrics: (Array.isArray(config.metrics) ? config.metrics : SYSTEM_METRICS).join(","),
        connectionId: get("connectionId"),
        connectionIds: hostIds.join(","),
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    }
    case "familee":
      return {
        connectionId: get("connectionId"),
        days: get("days") || "14",
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    case "homeassistant-switch":
    case "homeassistant-camera":
      return {
        entityLabels: config.entityLabels ? JSON.stringify(config.entityLabels) : "",
        connectionId: get("connectionId"),
        entity: get("entity"),
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    case "homeassistant-sensor":
      return {
        entityLabels: config.entityLabels ? JSON.stringify(config.entityLabels) : "",
        connectionId: get("connectionId"),
        entity: get("entity"),
        resources: get("resources") || "numbers",
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    case "homeassistant-list":
      return {
        entityLabels: config.entityLabels ? JSON.stringify(config.entityLabels) : "",
        connectionId: get("connectionId"),
        entities: (Array.isArray(config.entities) ? config.entities : []).join(","),
        resources: get("resources") || "numbers",
        groupByDomain: config.groupByDomain === true ? "true" : "false",
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    case "homeassistant-icons":
      return {
        entityLabels: config.entityLabels ? JSON.stringify(config.entityLabels) : "",
        connectionId: get("connectionId"),
        entities: (Array.isArray(config.entities) ? config.entities : []).join(","),
        resources: get("resources") || "numbers",
        groupByDomain: config.groupByDomain === true ? "true" : "false",
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    case "weather":
      return {
        source: get("source") || "openmeteo",
        view: get("view") || "large",
        place: get("place"),
        latitude: typeof config.latitude === "number" ? String(config.latitude) : "",
        longitude: typeof config.longitude === "number" ? String(config.longitude) : "",
        connectionId: get("connectionId"),
        entityId: get("entityId"),
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
        unit: get("unit") || "c",
      };
    case "finapp-balance":
    case "finapp-accounts":
    case "finapp-month":
    case "finapp-categories":
    case "finapp-budgets":
    case "finapp-debts":
    case "finapp-upcoming":
    case "finapp-add":
    case "fitapp":
      return {
        connectionId: get("connectionId"),
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    case "proxmox":
      return {
        connectionId: get("connectionId"),
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
        showGuests: config.showGuests === false ? "false" : "true",
      };
    case "proxmox-node":
    case "proxmox-network":
      return {
        connectionId: get("connectionId"),
        node: get("node"),
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    case "speedtest":
    case "traefik":
    case "crowdsec":
    case "databasus":
    case "zerobyte":
    case "adguard":
    case "note-add":
      return {
        connectionId: get("connectionId"),
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    case "proxmox-guest":
      return {
        connectionId: get("connectionId"),
        node: get("node"),
        vmid: get("vmid"),
        guestKind: get("guestKind") || "vm",
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    case "proxmox-rrd":
      return {
        connectionId: get("connectionId"),
        targetKind: get("targetKind") || "node",
        node: get("node"),
        vmid: get("vmid"),
        timeframe: get("timeframe") || "day",
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    case "proxmox-storage":
    case "proxmox-tasks":
    case "proxmox-backups":
    case "proxmox-info":
    case "proxmox-replication":
    case "proxmox-ha":
      return {
        connectionId: get("connectionId"),
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    case "openwrt":
      return {
        connectionId: get("connectionId"),
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    case "3x-ui":
      return {
        connectionId: get("connectionId"),
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
        showInbounds: config.showInbounds === false ? "false" : "true",
      };
    case "3x-ui-stats":
      return {
        connectionId: get("connectionId"),
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    case "immich":
      return {
        connectionId: get("connectionId"),
        sourceKind: get("sourceKind") || "album",
        sourceId: get("sourceId"),
        rotateMinutes:
          typeof config.rotateMinutes === "number" ? String(config.rotateMinutes) : "5",
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    case "forkop":
      return {
        connectionId: get("connectionId"),
        clashPort: typeof config.clashPort === "number" ? String(config.clashPort) : "9090",
        group: get("group") || "StressKVN-out",
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    default:
      // A removed widget type from an older page: an empty form, nothing to save.
      return {};
  }
}

export function buildConfig(
  type: WidgetType,
  form: Record<string, string>,
): Record<string, unknown> {
  const optional = (value: string) => (value.trim() ? value : undefined);
  switch (type) {
    case "link": {
      let rows: Array<{
        url?: string;
        title?: string;
        icon?: string;
        group?: string;
        showStatus?: string;
      }> = [];
      try {
        const parsed = JSON.parse(form.links || "[]");
        if (Array.isArray(parsed)) rows = parsed;
      } catch {
        rows = [];
      }
      const links = rows
        .map((row) => ({
          url: normalizeUrl(row.url ?? ""),
          title: row.title?.trim() ? row.title : undefined,
          icon: row.icon?.trim() ? row.icon : undefined,
          group: row.group?.trim() ? row.group.trim() : undefined,
          showStatus:
            row.showStatus === "true" ? true : row.showStatus === "false" ? false : undefined,
        }))
        .filter((row) => row.url.length > 0);
      return {
        links,
        view: form.view,
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
        showStatus: form.showStatus === "true",
      };
    }
    case "note":
      return {
        connectionId: optional(form.connectionId),
        noteId: optional(form.noteId),
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    case "checklist": {
      let rows: Array<{ text?: string; done?: boolean }> = [];
      try {
        const parsed = JSON.parse(form.items || "[]");
        if (Array.isArray(parsed)) rows = parsed;
      } catch {
        rows = [];
      }
      const items = rows
        .map((row) => ({ text: (row.text ?? "").trim(), done: row.done === true }))
        .filter((row) => row.text.length > 0);
      return {
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
        items,
      };
    }
    case "clock":
      return {
        place: optional(form.place),
        tz: optional(form.tz),
        format: form.format,
        view: form.view,
        face: form.face || "minimal",
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    case "status": {
      const mode = form.mode === "service" || form.mode === "response" ? form.mode : "checks";

      if (mode === "service") {
        return {
          mode,
          connectionId: optional(form.connectionId),
          path: form.path || "/",
          label: optional(form.label),
          method: form.method,
          expectStatus: Number(form.expectStatus) || 200,
          title: optional(form.title),
          showTitle: form.showTitle !== "false",
        };
      }

      if (mode === "response") {
        return {
          mode,
          url: form.url,
          connectionId: optional(form.connectionId),
          method: form.method,
          body: optional(form.body),
          label: optional(form.label),
          jsonPath: optional(form.jsonPath),
          title: optional(form.title),
          showTitle: form.showTitle !== "false",
        };
      }

      let rows: StatusRow[] = [];
      try {
        const parsed = JSON.parse(form.items || "[]");
        if (Array.isArray(parsed)) rows = parsed as StatusRow[];
      } catch {
        rows = [];
      }
      const items = rows
        .map((row) => ({
          url: normalizeUrl(row.url ?? ""),
          label: row.label?.trim() ? row.label : undefined,
          ...(row.intervalMinutes ? { intervalMinutes: Number(row.intervalMinutes) } : {}),
          ...(row.retries ? { retries: Number(row.retries) } : {}),
          ...(row.paused ? { paused: true } : {}),
        }))
        .filter((row) => row.url.length > 0);
      return {
        mode,
        items,
        method: form.method,
        expectStatus: Number(form.expectStatus) || 200,
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    }
    case "container": {
      let rows: ContainerRow[] = [];
      try {
        const parsed = JSON.parse(form.items || "[]");
        if (Array.isArray(parsed)) rows = parsed as ContainerRow[];
      } catch {
        rows = [];
      }
      const items = rows
        .filter((row) => row.id)
        .map((row) => ({
          id: row.id,
          name: row.name?.trim() ? row.name : undefined,
          description: row.description?.trim() ? row.description : undefined,
          icon: row.icon?.trim() ? row.icon : undefined,
          url: normalizeUrl(row.url ?? "") || undefined,
        }));
      const service =
        form.mode === "grid" || items.length === 0 ? null : parseFormJson(form.service);
      return {
        ...(service ? { service } : {}),
        connectionId: optional(form.connectionId),
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
        mode: form.mode || "single",
        resources: form.resources || "numbers",
        items,
      };
    }
    case "system": {
      const connectionIds = (form.connectionIds ? form.connectionIds.split(",") : []).map((id) =>
        id === "local" ? "" : id,
      );
      return {
        resources: form.resources || "numbers",
        metrics: (form.metrics ? form.metrics.split(",") : []).filter((metric) =>
          (SYSTEM_METRICS as readonly string[]).includes(metric),
        ),
        connectionId: optional(connectionIds.find((id) => id) ?? ""),
        connectionIds,
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    }
    case "familee":
      return {
        connectionId: optional(form.connectionId),
        days: Number(form.days) || 14,
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    case "homeassistant-switch":
    case "homeassistant-camera":
      return {
        ...(form.entityLabels ? { entityLabels: parseFormJson(form.entityLabels) } : {}),
        connectionId: optional(form.connectionId),
        entity: optional(form.entity),
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    case "homeassistant-sensor":
      return {
        ...(form.entityLabels ? { entityLabels: parseFormJson(form.entityLabels) } : {}),
        connectionId: optional(form.connectionId),
        entity: optional(form.entity),
        resources: form.resources || "numbers",
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    case "homeassistant-list":
      return {
        ...(form.entityLabels ? { entityLabels: parseFormJson(form.entityLabels) } : {}),
        connectionId: optional(form.connectionId),
        entities: (form.entities ? form.entities.split(",") : []).filter(Boolean),
        resources: form.resources || "numbers",
        groupByDomain: form.groupByDomain === "true",
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    case "homeassistant-icons":
      return {
        ...(form.entityLabels ? { entityLabels: parseFormJson(form.entityLabels) } : {}),
        connectionId: optional(form.connectionId),
        entities: (form.entities ? form.entities.split(",") : []).filter(Boolean),
        resources: form.resources || "numbers",
        groupByDomain: form.groupByDomain === "true",
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    case "weather": {
      const source = form.source === "homeassistant" ? "homeassistant" : "openmeteo";
      const view = form.view === "small" ? "small" : "large";
      if (source === "homeassistant") {
        return {
          source,
          view,
          connectionId: optional(form.connectionId),
          entityId: optional(form.entityId),
          title: optional(form.title),
          showTitle: form.showTitle !== "false",
          unit: form.unit === "f" ? "f" : "c",
        };
      }
      const latitude = Number(form.latitude);
      const longitude = Number(form.longitude);
      return {
        source,
        view,
        place: optional(form.place),
        latitude: form.latitude.trim() && Number.isFinite(latitude) ? latitude : undefined,
        longitude: form.longitude.trim() && Number.isFinite(longitude) ? longitude : undefined,
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
        unit: form.unit === "f" ? "f" : "c",
      };
    }
    case "finapp-balance":
    case "finapp-accounts":
    case "finapp-month":
    case "finapp-categories":
    case "finapp-budgets":
    case "finapp-debts":
    case "finapp-upcoming":
    case "finapp-add":
    case "fitapp":
      return {
        connectionId: optional(form.connectionId),
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    case "proxmox":
      return {
        connectionId: optional(form.connectionId),
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
        showGuests: form.showGuests !== "false",
      };
    case "proxmox-node":
    case "proxmox-network":
      return {
        connectionId: optional(form.connectionId),
        node: optional(form.node),
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    case "speedtest":
    case "traefik":
    case "crowdsec":
    case "databasus":
    case "zerobyte":
    case "adguard":
    case "note-add":
      return {
        connectionId: optional(form.connectionId),
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    case "proxmox-guest":
      return {
        connectionId: optional(form.connectionId),
        node: optional(form.node),
        vmid: optional(form.vmid),
        guestKind: form.guestKind === "lxc" ? "lxc" : "vm",
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    case "proxmox-rrd":
      return {
        connectionId: optional(form.connectionId),
        targetKind:
          form.targetKind === "vm" || form.targetKind === "lxc" ? form.targetKind : "node",
        node: optional(form.node),
        vmid: optional(form.vmid),
        timeframe: form.timeframe === "week" || form.timeframe === "month" ? form.timeframe : "day",
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    case "proxmox-storage":
    case "proxmox-tasks":
    case "proxmox-backups":
    case "proxmox-info":
    case "proxmox-replication":
    case "proxmox-ha":
      return {
        connectionId: optional(form.connectionId),
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    case "openwrt":
      return {
        connectionId: optional(form.connectionId),
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    case "3x-ui":
      return {
        connectionId: optional(form.connectionId),
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
        showInbounds: form.showInbounds !== "false",
      };
    case "3x-ui-stats":
      return {
        connectionId: optional(form.connectionId),
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    case "immich":
      return {
        connectionId: optional(form.connectionId),
        sourceKind: form.sourceKind === "person" ? "person" : "album",
        sourceId: optional(form.sourceId),
        rotateMinutes: Math.min(1440, Math.max(0, Number(form.rotateMinutes) || 0)),
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    case "forkop":
      return {
        connectionId: optional(form.connectionId),
        clashPort: Math.min(65535, Math.max(1, Number(form.clashPort) || 9090)),
        group: optional(form.group) ?? "StressKVN-out",
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    default:
      return {};
  }
}
