"use client";

import { Code, Eye, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { IconPicker } from "@/components/icon-picker";
import { ImageField } from "@/components/image-field";
import { useConfirm } from "@/components/providers/confirm-provider";
import { Tooltip } from "@/components/tooltip";
import {
  isHaCameraDomain,
  isHaControlDomain,
  isHaPickableDomain,
  isHaSensorDomain,
} from "@/lib/homeassistant";
import { AGENT_PROVIDER_ID, INFRA_PROVIDERS } from "@/lib/infra";
import { guessIconRef } from "@/lib/selfhst";
import { cityFromZone } from "@/lib/time";
import { UPTIME_METHODS } from "@/lib/uptime";
import {
  defaultWidgetConfig,
  SYSTEM_METRICS,
  type WidgetData,
  type WidgetType,
} from "@/lib/widgets";
import { NoteWidget } from "@/widgets/note";
import type { ConnectionOption } from "./grid-board";
import { MarkdownToolbar } from "./note-toolbar";
import { SpeedtestFields } from "./speedtest-fields";

const inputClass = "input w-full";
const textareaClass = "textarea w-full";
const labelClass = "flex flex-col gap-1 text-sm";
const buttonClass = "btn btn-primary";
const ghostButtonClass = "btn btn-ghost btn-sm";

/** Link row identifier. `crypto.randomUUID` is unavailable over HTTP (not a secure context). */
function uid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Appends a scheme to the URL if missing; an empty value stays empty. */
function normalizeUrl(value: string): string {
  const url = value.trim();
  if (url === "") return "";
  if (/^https?:\/\//i.test(url)) return url;
  return `https://${url}`;
}

interface WidgetLayout {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Widget form. It works both for creating (type/layout/pageId are passed) and for editing
 * (widget is passed): when creating, data is entered first and then the widget is saved.
 */
export function WidgetEditor({
  connections,
  onClose,
  onSaved,
  widget,
  type,
  pageId,
  layout,
}: {
  connections: ConnectionOption[];
  onClose: () => void;
  onSaved: (widget: WidgetData) => void;
  widget?: WidgetData;
  type?: WidgetType;
  pageId?: string;
  layout?: WidgetLayout;
}) {
  const t = useTranslations();
  const confirm = useConfirm();
  const effectiveType = (widget?.type ?? type) as WidgetType;
  const [form, setForm] = useState<Record<string, string>>(() =>
    initialForm(effectiveType, widget?.config ?? defaultWidgetConfig(effectiveType)),
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set(key: string, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const config = buildConfig(effectiveType, form);
      const res = widget
        ? await fetch(`/api/widgets/${widget.id}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ config }),
          })
        : await fetch(`/api/pages/${pageId}/widgets`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ type: effectiveType, config, layout }),
          });
      if (!res.ok) throw new Error("request failed");
      const { widget: saved } = (await res.json()) as { widget: WidgetData };
      onSaved(saved);
    } catch {
      setError(t("common.genericError"));
    } finally {
      setPending(false);
    }
  }

  async function requestClose() {
    if (await confirm({ description: t("builder.confirmClose") })) onClose();
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicking the backdrop closes the dialog
    <div
      className="hh-editor-backdrop widget-no-drag fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) void requestClose();
      }}
    >
      <form
        onSubmit={save}
        className={`relative flex max-h-[85vh] w-full flex-col gap-3 overflow-y-auto rounded-box border border-base-300 bg-base-100 p-4 shadow-lg ${effectiveType === "note" ? "max-w-xl" : "max-w-md"}`}
      >
        <button
          type="button"
          aria-label={t("common.close")}
          className="btn btn-circle btn-error btn-sm absolute top-3 right-3 z-10 shadow-md"
          onClick={() => void requestClose()}
        >
          <X className="size-4" />
        </button>
        <h2 className="pr-10 font-semibold text-base">{t("builder.edit")}</h2>
        <Fields type={effectiveType} form={form} set={set} connections={connections} />
        {error && <p className="text-error text-sm">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={ghostButtonClass} onClick={() => void requestClose()}>
            {t("builder.cancel")}
          </button>
          <button type="submit" className={buttonClass} disabled={pending}>
            {t("builder.save")}
          </button>
        </div>
      </form>
    </div>
  );
}

function initialForm(type: WidgetType, config: Record<string, unknown>): Record<string, string> {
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
              id: uid(),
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
        text: get("text"),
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
              id: uid(),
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
      const legacyUrl = get("url");
      const rows = (Array.isArray(config.items) ? config.items : []).map((it) => {
        const item = (it ?? {}) as { url?: unknown; label?: unknown };
        return {
          id: uid(),
          url: item.url ? String(item.url) : "",
          label: item.label ? String(item.label) : "",
        };
      });
      if (rows.length === 0 && legacyUrl) {
        rows.push({ id: uid(), url: legacyUrl, label: get("label") });
      }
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
        connectionId: get("connectionId"),
        entity: get("entity"),
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    case "homeassistant-sensor":
      return {
        connectionId: get("connectionId"),
        entity: get("entity"),
        resources: get("resources") || "numbers",
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    case "homeassistant-list":
      return {
        connectionId: get("connectionId"),
        entities: (Array.isArray(config.entities) ? config.entities : []).join(","),
        resources: get("resources") || "numbers",
        groupByDomain: config.groupByDomain === true ? "true" : "false",
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
      };
    case "homeassistant-icons":
      return {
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
      return {
        provider: get("provider") || "cloudflare",
        serverId: get("serverId") || "auto",
        serverUrl: get("serverUrl"),
        title: get("title"),
        showTitle: config.showTitle === false ? "false" : "true",
        intervalMinutes:
          typeof config.intervalMinutes === "number" ? String(config.intervalMinutes) : "0",
        results: Array.isArray(config.results)
          ? JSON.stringify(config.results)
          : config.lastResult
            ? JSON.stringify([config.lastResult])
            : "",
      };
    case "traefik":
    case "crowdsec":
    case "databasus":
    case "zerobyte":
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

function buildConfig(type: WidgetType, form: Record<string, string>): Record<string, unknown> {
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
        text: form.text,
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
      return {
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
        connectionId: optional(form.connectionId),
        entity: optional(form.entity),
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    case "homeassistant-sensor":
      return {
        connectionId: optional(form.connectionId),
        entity: optional(form.entity),
        resources: form.resources || "numbers",
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    case "homeassistant-list":
      return {
        connectionId: optional(form.connectionId),
        entities: (form.entities ? form.entities.split(",") : []).filter(Boolean),
        resources: form.resources || "numbers",
        groupByDomain: form.groupByDomain === "true",
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
      };
    case "homeassistant-icons":
      return {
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
    case "speedtest": {
      // The measurement history rides along untouched (the server appends to it).
      let results: unknown;
      try {
        results = form.results ? JSON.parse(form.results) : undefined;
      } catch {
        results = undefined;
      }
      return {
        provider: form.provider || "cloudflare",
        serverId: form.serverId || "auto",
        serverUrl: optional(form.serverUrl),
        title: optional(form.title),
        showTitle: form.showTitle !== "false",
        intervalMinutes: Math.min(10080, Math.max(0, Number(form.intervalMinutes) || 0)),
        results,
      };
    }
    case "traefik":
    case "crowdsec":
    case "databasus":
    case "zerobyte":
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

interface LinkRow {
  id: string;
  url: string;
  title: string;
  icon: string;
  group?: string;
  showStatus?: string;
}

interface ChecklistRow {
  id: string;
  text: string;
  done: boolean;
}

/** Checklist editor: text rows with a done checkbox, added and removed like the link rows. */
function ChecklistFields({
  form,
  set,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
}) {
  const t = useTranslations();
  let rows: ChecklistRow[] = [];
  try {
    const parsed = JSON.parse(form.items || "[]");
    if (Array.isArray(parsed)) rows = parsed as ChecklistRow[];
  } catch {
    rows = [];
  }

  function update(next: ChecklistRow[]) {
    set("items", JSON.stringify(next));
  }

  return (
    <div className="flex flex-col gap-3">
      <label className={labelClass}>
        <span className="text-base-content/60">{t("field.label")}</span>
        <input
          className={inputClass}
          value={form.title}
          onChange={(e) => set("title", e.target.value)}
        />
      </label>
      <label className="flex items-center gap-1.5 text-sm">
        <input
          type="checkbox"
          className="checkbox checkbox-sm"
          checked={form.showTitle !== "false"}
          onChange={(e) => set("showTitle", e.target.checked ? "true" : "false")}
        />
        <span>{t("field.showTitle")}</span>
      </label>
      <div className="flex flex-col gap-2">
        {rows.map((row) => (
          <div
            key={row.id}
            className="flex items-center gap-2 rounded-box border border-base-300 p-2"
          >
            <input
              type="checkbox"
              className="checkbox checkbox-sm shrink-0"
              checked={row.done}
              onChange={(e) =>
                update(
                  rows.map((one) => (one.id === row.id ? { ...one, done: e.target.checked } : one)),
                )
              }
            />
            <input
              className={`${inputClass} min-w-0 flex-1`}
              placeholder={t("checklist.item")}
              value={row.text}
              onChange={(e) =>
                update(
                  rows.map((one) => (one.id === row.id ? { ...one, text: e.target.value } : one)),
                )
              }
            />
            <button
              type="button"
              className={`${ghostButtonClass} shrink-0 text-error`}
              onClick={() => update(rows.filter((one) => one.id !== row.id))}
              disabled={rows.length <= 1}
            >
              {t("builder.delete")}
            </button>
          </div>
        ))}
        <button
          type="button"
          className={`${ghostButtonClass} self-start`}
          onClick={() => update([...rows, { id: uid(), text: "", done: false }])}
        >
          {t("checklist.add")}
        </button>
      </div>
    </div>
  );
}

/** Link list editor: rows can be added and removed. */
function LinkRows({
  form,
  set,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
}) {
  const t = useTranslations();
  let links: LinkRow[] = [];
  try {
    const parsed = JSON.parse(form.links || "[]");
    if (Array.isArray(parsed)) links = parsed as LinkRow[];
  } catch {
    links = [];
  }

  function update(next: LinkRow[]) {
    set("links", JSON.stringify(next));
  }

  function change(
    id: string,
    key: "url" | "title" | "icon" | "group" | "showStatus",
    value: string,
  ) {
    update(links.map((row) => (row.id === id ? { ...row, [key]: value } : row)));
  }

  return (
    <div className="flex flex-col gap-2">
      {links.map((row) => (
        <div key={row.id} className="flex flex-col gap-2 rounded-box border border-base-300 p-2">
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.url")}</span>
            <input
              className={inputClass}
              value={row.url}
              onChange={(e) => change(row.id, "url", e.target.value)}
              required
            />
          </label>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.linkTitle")}</span>
            <input
              className={inputClass}
              value={row.title}
              onChange={(e) => change(row.id, "title", e.target.value)}
            />
          </label>
          <div className={labelClass}>
            <span className="text-base-content/60">{t("field.icon")}</span>
            <ImageField value={row.icon} onChange={(url) => change(row.id, "icon", url)} />
          </div>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.group")}</span>
            <input
              className={inputClass}
              value={row.group ?? ""}
              onChange={(e) => change(row.id, "group", e.target.value)}
            />
          </label>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("link.showStatus")}</span>
            <select
              className={inputClass}
              value={row.showStatus ?? "inherit"}
              onChange={(e) => change(row.id, "showStatus", e.target.value)}
            >
              <option value="inherit">{t("link.statusInherit")}</option>
              <option value="true">{t("link.statusShow")}</option>
              <option value="false">{t("link.statusHide")}</option>
            </select>
          </label>
          <button
            type="button"
            className={`${ghostButtonClass} self-end text-error`}
            onClick={() => update(links.filter((one) => one.id !== row.id))}
            disabled={links.length <= 1}
          >
            {t("builder.delete")}
          </button>
        </div>
      ))}
      <button
        type="button"
        className={`${ghostButtonClass} self-start`}
        onClick={() =>
          update([
            ...links,
            { id: uid(), url: "", title: "", icon: "", group: "", showStatus: "inherit" },
          ])
        }
      >
        {t("field.addLink")}
      </button>
    </div>
  );
}

function Fields({
  type,
  form,
  set,
  connections,
}: {
  type: WidgetType;
  form: Record<string, string>;
  set: (key: string, value: string) => void;
  connections: ConnectionOption[];
}) {
  const t = useTranslations();
  const locale = useLocale();
  const famileeConnections = connections.filter((c) => c.providerId === "familee");
  const proxmoxConnections = connections.filter((c) => c.providerId === "proxmox");
  const openwrtConnections = connections.filter((c) => c.providerId === "openwrt");
  const xuiConnections = connections.filter((c) => c.providerId === "3x-ui");
  const hostConnections = connections.filter((c) => c.providerId === AGENT_PROVIDER_ID);
  const [zones, setZones] = useState<string[]>([]);
  const noteTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [notePreview, setNotePreview] = useState(true);
  useEffect(() => {
    const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
    if (intl.supportedValuesOf) setZones(intl.supportedValuesOf("timeZone"));
  }, []);

  // The clock's city search (like the weather one): typing a city in any language finds it,
  // and picking it sets both the timezone and the label the widget shows.
  const [cityQuery, setCityQuery] = useState(form.place || "");
  const [cityPlaces, setCityPlaces] = useState<PlaceListItem[]>([]);
  const [citySearching, setCitySearching] = useState(false);
  const [chosenCity, setChosenCity] = useState(form.place || "");
  useEffect(() => {
    const term = cityQuery.trim();
    if (term.length < 2 || term === chosenCity) {
      setCityPlaces([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void (async () => {
        setCitySearching(true);
        try {
          const res = await fetch(
            `/api/weather/geocode?q=${encodeURIComponent(term)}&lang=${locale}`,
          );
          const data = (await res.json()) as { places?: PlaceListItem[] };
          setCityPlaces(data.places ?? []);
        } catch {
          setCityPlaces([]);
        } finally {
          setCitySearching(false);
        }
      })();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [cityQuery, chosenCity, locale]);

  function chooseCity(place: PlaceListItem) {
    const label = [place.name, place.region, place.country].filter(Boolean).join(", ");
    set("place", label);
    if (place.timezone) set("tz", place.timezone);
    setCityQuery(label);
    setChosenCity(label);
    setCityPlaces([]);
  }
  switch (type) {
    case "link":
      return (
        <>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.viewLabel")}</span>
            <select
              className={inputClass}
              value={form.view}
              onChange={(e) => set("view", e.target.value)}
            >
              {/* "cards" is the tiles arrangement (the older "icons" value draws the same way). */}
              <option value="cards">{t("field.view.icons")}</option>
              <option value="list">{t("field.view.list")}</option>
            </select>
          </label>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.label")}</span>
            <input
              className={inputClass}
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
            />
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={form.showTitle !== "false"}
              onChange={(e) => set("showTitle", e.target.checked ? "true" : "false")}
            />
            <span>{t("field.showTitle")}</span>
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={form.showStatus === "true"}
              onChange={(e) => set("showStatus", e.target.checked ? "true" : "false")}
            />
            <span>{t("link.showStatus")}</span>
          </label>
          <LinkRows form={form} set={set} />
        </>
      );
    case "note":
      return (
        <>
          <div className="flex items-start gap-1.5">
            <div className="min-w-0 flex-1">
              <MarkdownToolbar
                getTextarea={() => noteTextareaRef.current}
                value={form.text ?? ""}
                onChange={(next) => set("text", next)}
              />
            </div>
            <div className="flex shrink-0 overflow-hidden rounded-field border border-base-300">
              <Tooltip label={t("noteToolbar.viewCode")}>
                <button
                  type="button"
                  className={`btn btn-sm btn-square border-0 ${notePreview ? "btn-ghost" : "btn-primary"}`}
                  aria-pressed={!notePreview}
                  aria-label={t("noteToolbar.viewCode")}
                  onClick={() => setNotePreview(false)}
                >
                  <Code className="size-4" />
                </button>
              </Tooltip>
              <Tooltip label={t("noteToolbar.viewPreview")}>
                <button
                  type="button"
                  className={`btn btn-sm btn-square border-0 ${notePreview ? "btn-primary" : "btn-ghost"}`}
                  aria-pressed={notePreview}
                  aria-label={t("noteToolbar.viewPreview")}
                  onClick={() => setNotePreview(true)}
                >
                  <Eye className="size-4" />
                </button>
              </Tooltip>
            </div>
          </div>
          {notePreview ? (
            <>
              <textarea
                ref={noteTextareaRef}
                className={textareaClass}
                rows={3}
                value={form.text}
                onChange={(e) => set("text", e.target.value)}
              />
              <div className="max-h-44 overflow-auto rounded-field border border-base-300 bg-base-100 p-1">
                <NoteWidget config={{ text: form.text ?? "", showTitle: false }} />
              </div>
            </>
          ) : (
            <textarea
              ref={noteTextareaRef}
              className={textareaClass}
              rows={6}
              value={form.text}
              onChange={(e) => set("text", e.target.value)}
            />
          )}
          <p className="text-base-content/50 text-xs">{t("note.markdownHint")}</p>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.label")}</span>
            <input
              className={inputClass}
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
            />
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={form.showTitle !== "false"}
              onChange={(e) => set("showTitle", e.target.checked ? "true" : "false")}
            />
            <span>{t("field.showTitle")}</span>
          </label>
        </>
      );
    case "checklist":
      return <ChecklistFields form={form} set={set} />;
    case "clock":
      return (
        <>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.viewLabel")}</span>
            <select
              className={inputClass}
              value={form.view}
              onChange={(e) => set("view", e.target.value)}
            >
              <option value="digital">{t("field.view.digital")}</option>
              <option value="analog">{t("field.view.analog")}</option>
            </select>
          </label>
          {form.view === "analog" && (
            <label className={labelClass}>
              <span className="text-base-content/60">{t("clock.face")}</span>
              <select
                className={inputClass}
                value={form.face}
                onChange={(e) => set("face", e.target.value)}
              >
                <option value="minimal">{t("clock.faceMinimal")}</option>
                <option value="classic">{t("clock.faceClassic")}</option>
                <option value="sport">{t("clock.faceSport")}</option>
                <option value="military">{t("clock.faceMilitary")}</option>
                <option value="casio">{t("clock.faceCasio")}</option>
              </select>
            </label>
          )}
          <label className={labelClass}>
            <span className="text-base-content/60">{t("weather.city")}</span>
            <input
              className={inputClass}
              value={cityQuery}
              onChange={(e) => setCityQuery(e.target.value)}
              placeholder={t("weather.cityPlaceholder")}
            />
          </label>
          {citySearching && (
            <span className="text-base-content/60 text-xs">{t("common.loading")}</span>
          )}
          {cityPlaces.length > 0 && (
            <ul className="flex max-h-40 flex-col gap-0.5 overflow-y-auto rounded-box border border-base-300 p-1">
              {cityPlaces.map((place) => (
                <li key={`${place.name}-${place.lat}-${place.lon}`}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-field px-1 py-1 text-left hover:bg-base-200"
                    // The list must not be replaced before the click lands: the input would blur first.
                    onMouseDown={(event) => {
                      event.preventDefault();
                      chooseCity(place);
                    }}
                  >
                    <span className="min-w-0 flex-1 truncate text-sm">{place.name}</span>
                    <span className="shrink-0 text-base-content/50 text-xs">
                      {[place.region, place.country].filter(Boolean).join(", ")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.tz")}</span>
            <input
              className={inputClass}
              list="tz-list"
              placeholder="Europe/Moscow"
              value={form.tz}
              onChange={(e) => {
                set("tz", e.target.value);
                // A hand-typed zone has no chosen city label: the widget derives one from it.
                set("place", "");
                setCityQuery("");
                setChosenCity("");
              }}
            />
            <span className="text-base-content/60 text-xs">
              {form.place || cityFromZone(form.tz) || "—"}
            </span>
          </label>
          <datalist id="tz-list">
            {zones.map((zone) => (
              <option key={zone} value={zone} />
            ))}
          </datalist>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.format")}</span>
            <select
              className={inputClass}
              value={form.format}
              onChange={(e) => set("format", e.target.value)}
            >
              <option value="24">24</option>
              <option value="12">12</option>
            </select>
          </label>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.label")}</span>
            <input
              className={inputClass}
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
            />
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={form.showTitle !== "false"}
              onChange={(e) => set("showTitle", e.target.checked ? "true" : "false")}
            />
            <span>{t("field.showTitle")}</span>
          </label>
        </>
      );
    case "status":
      return (
        <>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("status.mode")}</span>
            <select
              className={inputClass}
              value={form.mode}
              onChange={(e) => set("mode", e.target.value)}
            >
              <option value="checks">{t("status.modeChecks")}</option>
              <option value="service">{t("status.modeService")}</option>
              <option value="response">{t("status.modeResponse")}</option>
            </select>
          </label>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.label")}</span>
            <input
              className={inputClass}
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
            />
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={form.showTitle !== "false"}
              onChange={(e) => set("showTitle", e.target.checked ? "true" : "false")}
            />
            <span>{t("field.showTitle")}</span>
          </label>

          {form.mode === "service" && (
            <>
              <label className={labelClass}>
                <span className="text-base-content/60">{t("field.connection")}</span>
                <select
                  className={inputClass}
                  value={form.connectionId}
                  onChange={(e) => {
                    const id = e.target.value;
                    set("connectionId", id);
                    const providerId = connections.find((c) => c.id === id)?.providerId;
                    const provider = INFRA_PROVIDERS.find((p) => p.id === providerId);
                    if (provider && (form.path.trim() === "" || form.path.trim() === "/")) {
                      set("path", provider.statusPath);
                    }
                  }}
                >
                  <option value="">{t("field.connectionNone")}</option>
                  {connections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.providerId} — {c.baseUrl}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                <span className="text-base-content/60">{t("field.path")}</span>
                <input
                  className={inputClass}
                  value={form.path}
                  onChange={(e) => set("path", e.target.value)}
                  placeholder="/api/config"
                />
              </label>
              <label className={labelClass}>
                <span className="text-base-content/60">{t("field.label")}</span>
                <input
                  className={inputClass}
                  value={form.label}
                  onChange={(e) => set("label", e.target.value)}
                />
              </label>
              <label className={labelClass}>
                <span className="text-base-content/60">{t("field.method")}</span>
                <select
                  className={inputClass}
                  value={form.method}
                  onChange={(e) => set("method", e.target.value)}
                >
                  <option value="GET">GET</option>
                  <option value="HEAD">HEAD</option>
                </select>
              </label>
              <label className={labelClass}>
                <span className="text-base-content/60">{t("field.expectStatus")}</span>
                <input
                  className={inputClass}
                  type="number"
                  min={100}
                  max={599}
                  value={form.expectStatus}
                  onChange={(e) => set("expectStatus", e.target.value)}
                />
              </label>
            </>
          )}

          {form.mode === "response" && (
            <>
              <label className={labelClass}>
                <span className="text-base-content/60">{t("field.url")}</span>
                <input
                  className={inputClass}
                  value={form.url}
                  onChange={(e) => set("url", e.target.value)}
                  required
                />
              </label>
              <label className={labelClass}>
                <span className="text-base-content/60">{t("field.connection")}</span>
                <select
                  className={inputClass}
                  value={form.connectionId}
                  onChange={(e) => set("connectionId", e.target.value)}
                >
                  <option value="">{t("field.connectionNone")}</option>
                  {connections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.providerId} — {c.baseUrl}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                <span className="text-base-content/60">{t("field.method")}</span>
                <select
                  className={inputClass}
                  value={form.method}
                  onChange={(e) => set("method", e.target.value)}
                >
                  <option value="GET">GET</option>
                  <option value="POST">POST</option>
                </select>
              </label>
              <label className={labelClass}>
                <span className="text-base-content/60">{t("field.label")}</span>
                <input
                  className={inputClass}
                  value={form.label}
                  onChange={(e) => set("label", e.target.value)}
                />
              </label>
              <label className={labelClass}>
                <span className="text-base-content/60">{t("field.body")}</span>
                <textarea
                  className={textareaClass}
                  rows={3}
                  value={form.body}
                  onChange={(e) => set("body", e.target.value)}
                />
              </label>
              <label className={labelClass}>
                <span className="text-base-content/60">{t("status.jsonPath")}</span>
                <input
                  className={inputClass}
                  placeholder="data.temp"
                  value={form.jsonPath}
                  onChange={(e) => set("jsonPath", e.target.value)}
                />
              </label>
            </>
          )}

          {form.mode !== "service" && form.mode !== "response" && (
            <>
              <StatusRows form={form} set={set} />
              <label className={labelClass}>
                <span className="text-base-content/60">{t("field.method")}</span>
                <select
                  className={inputClass}
                  value={form.method}
                  onChange={(e) => set("method", e.target.value)}
                >
                  {UPTIME_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {method}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                <span className="text-base-content/60">{t("field.expectStatus")}</span>
                <input
                  className={inputClass}
                  type="number"
                  min={100}
                  max={599}
                  value={form.expectStatus}
                  onChange={(e) => set("expectStatus", e.target.value)}
                />
              </label>
            </>
          )}
        </>
      );
    case "container":
      return <ContainerFields form={form} set={set} connections={connections} />;
    case "system": {
      const selected = form.metrics ? form.metrics.split(",").filter(Boolean) : [];
      const toggle = (metric: string) => {
        const next = selected.includes(metric)
          ? selected.filter((name) => name !== metric)
          : [...selected, metric];
        // At least one metric stays: otherwise the widget would show nothing at all.
        if (next.length > 0) set("metrics", next.join(","));
      };
      const selectedHosts = form.connectionIds
        ? form.connectionIds.split(",").filter(Boolean)
        : ["local"];
      const toggleHost = (id: string) => {
        const next = selectedHosts.includes(id)
          ? selectedHosts.filter((host) => host !== id)
          : [...selectedHosts, id];
        if (next.length > 0) set("connectionIds", next.join(","));
      };
      return (
        <>
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-base-content/60">{t("system.hosts")}</span>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                className="checkbox checkbox-sm"
                checked={selectedHosts.includes("local")}
                onChange={() => toggleHost("local")}
              />
              <span>{t("system.hostLocal")}</span>
            </label>
            {hostConnections.map((c) => (
              <label key={c.id} className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  className="checkbox checkbox-sm"
                  checked={selectedHosts.includes(c.id)}
                  onChange={() => toggleHost(c.id)}
                />
                <span>{c.name || c.baseUrl}</span>
              </label>
            ))}
          </div>
          {hostConnections.length === 0 && (
            <p className="text-base-content/60 text-xs">{t("system.noHosts")}</p>
          )}
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.label")}</span>
            <input
              className={inputClass}
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
            />
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={form.showTitle !== "false"}
              onChange={(e) => set("showTitle", e.target.checked ? "true" : "false")}
            />
            <span>{t("field.showTitle")}</span>
          </label>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("system.resources")}</span>
            <select
              className={inputClass}
              value={form.resources}
              onChange={(e) => set("resources", e.target.value)}
            >
              <option value="numbers">{t("system.numbers")}</option>
              <option value="charts">{t("system.charts")}</option>
            </select>
          </label>
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-base-content/60">{t("system.metrics")}</span>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {(
                [
                  ["cpu", t("system.cpu")],
                  ["memory", t("system.memory")],
                  ["disk", t("system.disk")],
                  ["load", t("system.load")],
                  ["uptime", t("system.uptime")],
                  ["network", t("system.network")],
                  ["temp", t("system.temp")],
                ] as const
              ).map(([metric, label]) => (
                <label key={metric} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    className="checkbox checkbox-sm"
                    checked={selected.includes(metric)}
                    onChange={() => toggle(metric)}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>
        </>
      );
    }
    case "familee":
      return (
        <>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.connection")}</span>
            <select
              className={inputClass}
              value={form.connectionId}
              onChange={(e) => set("connectionId", e.target.value)}
            >
              <option value="">{t("field.connectionNone")}</option>
              {famileeConnections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name ? `${c.name} — ${c.baseUrl}` : c.baseUrl}
                </option>
              ))}
            </select>
          </label>
          {famileeConnections.length === 0 && (
            <p className="text-base-content/60 text-xs">{t("familee.addConnectionHint")}</p>
          )}
          <label className={labelClass}>
            <span className="text-base-content/60">{t("familee.days")}</span>
            <input
              className={inputClass}
              type="number"
              min={1}
              max={365}
              value={form.days}
              onChange={(e) => set("days", e.target.value)}
            />
          </label>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.label")}</span>
            <input
              className={inputClass}
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
            />
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={form.showTitle !== "false"}
              onChange={(e) => set("showTitle", e.target.checked ? "true" : "false")}
            />
            <span>{t("field.showTitle")}</span>
          </label>
        </>
      );
    case "proxmox":
      return (
        <>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.connection")}</span>
            <select
              className={inputClass}
              value={form.connectionId}
              onChange={(e) => set("connectionId", e.target.value)}
            >
              <option value="">{t("field.connectionNone")}</option>
              {proxmoxConnections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name ? `${c.name} — ${c.baseUrl}` : c.baseUrl}
                </option>
              ))}
            </select>
          </label>
          {proxmoxConnections.length === 0 && (
            <p className="text-base-content/60 text-xs">{t("proxmox.addConnectionHint")}</p>
          )}
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={form.showGuests !== "false"}
              onChange={(e) => set("showGuests", e.target.checked ? "true" : "false")}
            />
            <span>{t("proxmox.showGuests")}</span>
          </label>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.label")}</span>
            <input
              className={inputClass}
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
            />
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={form.showTitle !== "false"}
              onChange={(e) => set("showTitle", e.target.checked ? "true" : "false")}
            />
            <span>{t("field.showTitle")}</span>
          </label>
        </>
      );
    case "proxmox-node":
    case "proxmox-network":
      return (
        <>
          <ProxmoxConnectionSelect form={form} set={set} connections={connections} />
          <ProxmoxNodeSelect form={form} set={set} />
          <ProxmoxTitleFields form={form} set={set} />
        </>
      );
    case "speedtest":
      return (
        <>
          <p className="text-base-content/60 text-xs">{t("speedtest.hint")}</p>
          <SpeedtestFields form={form} set={set} />
          <label className={labelClass}>
            <span className="text-base-content/60">{t("speedtest.interval")}</span>
            <select
              className={inputClass}
              value={form.intervalMinutes ?? "0"}
              onChange={(e) => set("intervalMinutes", e.target.value)}
            >
              <option value="0">{t("speedtest.intManual")}</option>
              <option value="15">{t("speedtest.int15")}</option>
              <option value="30">{t("speedtest.int30")}</option>
              <option value="60">{t("speedtest.int60")}</option>
              <option value="360">{t("speedtest.int360")}</option>
              <option value="1440">{t("speedtest.int1440")}</option>
            </select>
          </label>
          <ProxmoxTitleFields form={form} set={set} />
        </>
      );
    case "traefik":
      return (
        <>
          <ProviderConnectionSelect
            providerId="traefik"
            hintKey="traefik.addConnectionHint"
            form={form}
            set={set}
            connections={connections}
          />
          <ProxmoxTitleFields form={form} set={set} />
        </>
      );
    case "crowdsec":
      return (
        <>
          <ProviderConnectionSelect
            providerId="crowdsec"
            hintKey="crowdsec.addConnectionHint"
            form={form}
            set={set}
            connections={connections}
          />
          <ProxmoxTitleFields form={form} set={set} />
        </>
      );
    case "databasus":
      return (
        <>
          <ProviderConnectionSelect
            providerId="databasus"
            hintKey="databasus.addConnectionHint"
            form={form}
            set={set}
            connections={connections}
          />
          <ProxmoxTitleFields form={form} set={set} />
        </>
      );
    case "zerobyte":
      return (
        <>
          <ProviderConnectionSelect
            providerId="zerobyte"
            hintKey="zerobyte.addConnectionHint"
            form={form}
            set={set}
            connections={connections}
          />
          <ProxmoxTitleFields form={form} set={set} />
        </>
      );
    case "proxmox-guest":
      return (
        <>
          <ProxmoxConnectionSelect form={form} set={set} connections={connections} />
          <ProxmoxGuestSelect form={form} set={set} />
          <ProxmoxTitleFields form={form} set={set} />
        </>
      );
    case "proxmox-rrd":
      return (
        <>
          <ProxmoxConnectionSelect form={form} set={set} connections={connections} />
          <label className={labelClass}>
            <span className="text-base-content/60">{t("proxmox.targetKind")}</span>
            <select
              className={inputClass}
              value={form.targetKind || "node"}
              onChange={(e) => set("targetKind", e.target.value)}
            >
              <option value="node">{t("proxmox.targetNode")}</option>
              <option value="vm">{t("proxmox.targetVm")}</option>
              <option value="lxc">{t("proxmox.targetLxc")}</option>
            </select>
          </label>
          {(form.targetKind || "node") === "node" ? (
            <ProxmoxNodeSelect form={form} set={set} />
          ) : (
            <ProxmoxGuestSelect form={form} set={set} />
          )}
          <label className={labelClass}>
            <span className="text-base-content/60">{t("proxmox.timeframe")}</span>
            <select
              className={inputClass}
              value={form.timeframe || "day"}
              onChange={(e) => set("timeframe", e.target.value)}
            >
              <option value="day">{t("proxmox.tfDay")}</option>
              <option value="week">{t("proxmox.tfWeek")}</option>
              <option value="month">{t("proxmox.tfMonth")}</option>
            </select>
          </label>
          <ProxmoxTitleFields form={form} set={set} />
        </>
      );
    case "proxmox-storage":
    case "proxmox-tasks":
    case "proxmox-backups":
    case "proxmox-info":
    case "proxmox-replication":
    case "proxmox-ha":
      return (
        <>
          <ProxmoxConnectionSelect form={form} set={set} connections={connections} />
          <ProxmoxTitleFields form={form} set={set} />
        </>
      );
    case "openwrt":
      return (
        <>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.connection")}</span>
            <select
              className={inputClass}
              value={form.connectionId}
              onChange={(e) => set("connectionId", e.target.value)}
            >
              <option value="">{t("field.connectionNone")}</option>
              {openwrtConnections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name ? `${c.name} — ${c.baseUrl}` : c.baseUrl}
                </option>
              ))}
            </select>
          </label>
          {openwrtConnections.length === 0 && (
            <p className="text-base-content/60 text-xs">{t("openwrt.addConnectionHint")}</p>
          )}
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.label")}</span>
            <input
              className={inputClass}
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
            />
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={form.showTitle !== "false"}
              onChange={(e) => set("showTitle", e.target.checked ? "true" : "false")}
            />
            <span>{t("field.showTitle")}</span>
          </label>
        </>
      );
    case "3x-ui":
      return (
        <>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.connection")}</span>
            <select
              className={inputClass}
              value={form.connectionId}
              onChange={(e) => set("connectionId", e.target.value)}
            >
              <option value="">{t("field.connectionNone")}</option>
              {xuiConnections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name ? `${c.name} — ${c.baseUrl}` : c.baseUrl}
                </option>
              ))}
            </select>
          </label>
          {xuiConnections.length === 0 && (
            <p className="text-base-content/60 text-xs">{t("xui.addConnectionHint")}</p>
          )}
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={form.showInbounds !== "false"}
              onChange={(e) => set("showInbounds", e.target.checked ? "true" : "false")}
            />
            <span>{t("xui.showInbounds")}</span>
          </label>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.label")}</span>
            <input
              className={inputClass}
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
            />
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={form.showTitle !== "false"}
              onChange={(e) => set("showTitle", e.target.checked ? "true" : "false")}
            />
            <span>{t("field.showTitle")}</span>
          </label>
        </>
      );
    case "3x-ui-stats":
      return (
        <>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.connection")}</span>
            <select
              className={inputClass}
              value={form.connectionId}
              onChange={(e) => set("connectionId", e.target.value)}
            >
              <option value="">{t("field.connectionNone")}</option>
              {xuiConnections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name ? `${c.name} — ${c.baseUrl}` : c.baseUrl}
                </option>
              ))}
            </select>
          </label>
          {xuiConnections.length === 0 && (
            <p className="text-base-content/60 text-xs">{t("xui.addConnectionHint")}</p>
          )}
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.label")}</span>
            <input
              className={inputClass}
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
            />
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={form.showTitle !== "false"}
              onChange={(e) => set("showTitle", e.target.checked ? "true" : "false")}
            />
            <span>{t("field.showTitle")}</span>
          </label>
        </>
      );
    case "immich":
      return <ImmichFields form={form} set={set} connections={connections} />;
    case "forkop":
      return (
        <>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.connection")}</span>
            <select
              className={inputClass}
              value={form.connectionId}
              onChange={(e) => set("connectionId", e.target.value)}
            >
              <option value="">{t("field.connectionNone")}</option>
              {openwrtConnections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name ? `${c.name} — ${c.baseUrl}` : c.baseUrl}
                </option>
              ))}
            </select>
          </label>
          {openwrtConnections.length === 0 && (
            <p className="text-base-content/60 text-xs">{t("forkop.addConnectionHint")}</p>
          )}
          <label className={labelClass}>
            <span className="text-base-content/60">{t("forkop.group")}</span>
            <input
              className={inputClass}
              value={form.group}
              onChange={(e) => set("group", e.target.value)}
            />
          </label>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("forkop.clashPort")}</span>
            <input
              className={inputClass}
              type="number"
              min={1}
              max={65535}
              value={form.clashPort}
              onChange={(e) => set("clashPort", e.target.value)}
            />
          </label>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.label")}</span>
            <input
              className={inputClass}
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
            />
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={form.showTitle !== "false"}
              onChange={(e) => set("showTitle", e.target.checked ? "true" : "false")}
            />
            <span>{t("field.showTitle")}</span>
          </label>
        </>
      );
    case "homeassistant-switch":
      return <HaSwitchFields form={form} set={set} connections={connections} />;
    case "homeassistant-sensor":
      return <HaSensorFields form={form} set={set} connections={connections} />;
    case "homeassistant-list":
      return <HaListFields form={form} set={set} connections={connections} />;
    case "homeassistant-icons":
      return <HaIconsFields form={form} set={set} connections={connections} />;
    case "homeassistant-camera":
      return <HaCameraFields form={form} set={set} connections={connections} />;
    case "weather":
      return <WeatherFields form={form} set={set} connections={connections} />;
    case "finapp-balance":
    case "finapp-accounts":
    case "finapp-month":
    case "finapp-categories":
    case "finapp-budgets":
    case "finapp-debts":
    case "finapp-upcoming":
    case "finapp-add":
      return <FinappBlockFields form={form} set={set} connections={connections} />;
    default:
      return null;
  }
}

/** A connection picker filtered to one provider (the traefik/crowdsec/databasus/zerobyte editors). */
function ProviderConnectionSelect({
  providerId,
  hintKey,
  form,
  set,
  connections,
}: {
  providerId: string;
  hintKey: string;
  form: Record<string, string>;
  set: (key: string, value: string) => void;
  connections: ConnectionOption[];
}) {
  const t = useTranslations();
  const filtered = connections.filter((c) => c.providerId === providerId);
  return (
    <>
      <label className={labelClass}>
        <span className="text-base-content/60">{t("field.connection")}</span>
        <select
          className={inputClass}
          value={form.connectionId}
          onChange={(e) => set("connectionId", e.target.value)}
        >
          <option value="">{t("field.connectionNone")}</option>
          {filtered.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name ? `${c.name} — ${c.baseUrl}` : c.baseUrl}
            </option>
          ))}
        </select>
      </label>
      {filtered.length === 0 && <p className="text-base-content/60 text-xs">{t(hintKey)}</p>}
    </>
  );
}

/** The Proxmox connection picker shared by the proxmox-family editors. */
function ProxmoxConnectionSelect({
  form,
  set,
  connections,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
  connections: ConnectionOption[];
}) {
  const t = useTranslations();
  const proxmoxConnections = connections.filter((c) => c.providerId === "proxmox");
  return (
    <>
      <label className={labelClass}>
        <span className="text-base-content/60">{t("field.connection")}</span>
        <select
          className={inputClass}
          value={form.connectionId}
          onChange={(e) => {
            set("connectionId", e.target.value);
            set("node", "");
            set("vmid", "");
          }}
        >
          <option value="">{t("field.connectionNone")}</option>
          {proxmoxConnections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name ? `${c.name} — ${c.baseUrl}` : c.baseUrl}
            </option>
          ))}
        </select>
      </label>
      {proxmoxConnections.length === 0 && (
        <p className="text-base-content/60 text-xs">{t("proxmox.addConnectionHint")}</p>
      )}
    </>
  );
}

/** The caption label + show-title checkbox shared by the proxmox-family editors. */
function ProxmoxTitleFields({
  form,
  set,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
}) {
  const t = useTranslations();
  return (
    <>
      <label className={labelClass}>
        <span className="text-base-content/60">{t("field.label")}</span>
        <input
          className={inputClass}
          value={form.title}
          onChange={(e) => set("title", e.target.value)}
        />
      </label>
      <label className="flex items-center gap-1.5 text-sm">
        <input
          type="checkbox"
          className="checkbox checkbox-sm"
          checked={form.showTitle !== "false"}
          onChange={(e) => set("showTitle", e.target.checked ? "true" : "false")}
        />
        <span>{t("field.showTitle")}</span>
      </label>
    </>
  );
}

interface ProxmoxResourceOption {
  kind: string;
  id: string;
  name: string;
  node: string;
}

/** Live node/guest lists of the chosen Proxmox connection, for the editors below. */
function useProxmoxResourceOptions(connectionId: string): ProxmoxResourceOption[] {
  const [items, setItems] = useState<ProxmoxResourceOption[]>([]);
  useEffect(() => {
    if (!connectionId) {
      setItems([]);
      return;
    }
    let active = true;
    void (async () => {
      try {
        const res = await fetch(`/api/proxmox?connectionId=${encodeURIComponent(connectionId)}`);
        const data = (await res.json()) as { resources?: ProxmoxResourceOption[] };
        if (active) setItems(Array.isArray(data.resources) ? data.resources : []);
      } catch {
        if (active) setItems([]);
      }
    })();
    return () => {
      active = false;
    };
  }, [connectionId]);
  return items;
}

/** The node picker of the proxmox-family editors. */
function ProxmoxNodeSelect({
  form,
  set,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
}) {
  const t = useTranslations();
  const resources = useProxmoxResourceOptions(form.connectionId ?? "");
  const nodes = resources.filter((r) => r.kind === "node");
  return (
    <label className={labelClass}>
      <span className="text-base-content/60">{t("proxmox.node")}</span>
      <select
        className={inputClass}
        value={form.node ?? ""}
        disabled={!form.connectionId}
        onChange={(e) => set("node", e.target.value)}
      >
        <option value="">{t("proxmox.pickNodeOption")}</option>
        {nodes.map((n) => (
          <option key={n.id || n.name} value={n.name}>
            {n.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The guest picker: one select whose value packs kind|node|vmid for the three fields. */
function ProxmoxGuestSelect({
  form,
  set,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
}) {
  const t = useTranslations();
  const resources = useProxmoxResourceOptions(form.connectionId ?? "");
  const guests = resources.filter((r) => r.kind === "vm" || r.kind === "lxc");
  const current =
    form.node && form.vmid ? `${form.guestKind || "vm"}|${form.node}|${form.vmid}` : "";
  return (
    <label className={labelClass}>
      <span className="text-base-content/60">{t("proxmox.guest")}</span>
      <select
        className={inputClass}
        value={current}
        disabled={!form.connectionId}
        onChange={(e) => {
          const [kind, node, vmid] = e.target.value.split("|");
          set("guestKind", kind === "lxc" ? "lxc" : "vm");
          set("node", node ?? "");
          set("vmid", vmid ?? "");
        }}
      >
        <option value="">{t("proxmox.pickGuestOption")}</option>
        {guests.map((g) => (
          <option key={g.id} value={`${g.kind}|${g.node}|${g.id.split("/").pop() ?? g.id}`}>
            {g.name} · {g.node} · {g.kind === "lxc" ? "CT" : "VM"} {g.id.split("/").pop()}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * The Immich widget's fields: the connection, then what to rotate through — an album or a
 * person, picked from the live list the connection serves — and how often. Changing the
 * connection or the kind clears the pick, since ids belong to one or the other.
 */
function ImmichFields({
  form,
  set,
  connections,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
  connections: ConnectionOption[];
}) {
  const t = useTranslations();
  const immichConnections = connections.filter((c) => c.providerId === "immich");
  const [items, setItems] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(false);
  const connectionId = form.connectionId ?? "";
  const sourceKind = form.sourceKind === "person" ? "person" : "album";

  useEffect(() => {
    if (!connectionId) {
      setItems([]);
      return;
    }
    let active = true;
    setLoading(true);
    void (async () => {
      try {
        const kind = sourceKind === "person" ? "people" : "albums";
        const res = await fetch(
          `/api/immich?connectionId=${encodeURIComponent(connectionId)}&kind=${kind}`,
        );
        const data = (await res.json()) as { items?: Array<{ id: string; name: string }> };
        if (active) setItems(Array.isArray(data.items) ? data.items : []);
      } catch {
        if (active) setItems([]);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [connectionId, sourceKind]);

  return (
    <>
      <label className={labelClass}>
        <span className="text-base-content/60">{t("field.connection")}</span>
        <select
          className={inputClass}
          value={connectionId}
          onChange={(e) => {
            set("connectionId", e.target.value);
            set("sourceId", "");
          }}
        >
          <option value="">{t("field.connectionNone")}</option>
          {immichConnections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name ? `${c.name} — ${c.baseUrl}` : c.baseUrl}
            </option>
          ))}
        </select>
      </label>
      {immichConnections.length === 0 && (
        <p className="text-base-content/60 text-xs">{t("immich.addConnectionHint")}</p>
      )}
      <label className={labelClass}>
        <span className="text-base-content/60">{t("immich.sourceKind")}</span>
        <select
          className={inputClass}
          value={sourceKind}
          onChange={(e) => {
            set("sourceKind", e.target.value);
            set("sourceId", "");
          }}
        >
          <option value="album">{t("immich.sourceAlbum")}</option>
          <option value="person">{t("immich.sourcePerson")}</option>
        </select>
      </label>
      <label className={labelClass}>
        <span className="text-base-content/60">
          {sourceKind === "person" ? t("immich.sourcePerson") : t("immich.sourceAlbum")}
        </span>
        <select
          className={inputClass}
          value={form.sourceId ?? ""}
          disabled={!connectionId || loading}
          onChange={(e) => set("sourceId", e.target.value)}
        >
          <option value="">{loading ? t("immich.loading") : t("immich.sourceNone")}</option>
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label className={labelClass}>
        <span className="text-base-content/60">{t("immich.rotateMinutes")}</span>
        <input
          className={inputClass}
          type="number"
          min={0}
          max={1440}
          value={form.rotateMinutes ?? "5"}
          onChange={(e) => set("rotateMinutes", e.target.value)}
        />
        <span className="text-base-content/50 text-xs">{t("immich.rotateHint")}</span>
      </label>
      <label className={labelClass}>
        <span className="text-base-content/60">{t("field.label")}</span>
        <input
          className={inputClass}
          value={form.title}
          onChange={(e) => set("title", e.target.value)}
        />
      </label>
      <label className="flex items-center gap-1.5 text-sm">
        <input
          type="checkbox"
          className="checkbox checkbox-sm"
          checked={form.showTitle !== "false"}
          onChange={(e) => set("showTitle", e.target.checked ? "true" : "false")}
        />
        <span>{t("field.showTitle")}</span>
      </label>
    </>
  );
}

interface ContainerRow {
  id: string;
  name: string;
  description: string;
  icon: string;
  url: string;
  image?: string;
}

interface ContainerListItem {
  id: string;
  name: string;
  image: string;
  state: string;
}

function parseRows(value: string): ContainerRow[] {
  try {
    const parsed = JSON.parse(value || "[]");
    if (Array.isArray(parsed)) {
      return (parsed as ContainerRow[]).map((row) => ({
        id: String(row.id ?? ""),
        name: row.name ? String(row.name) : "",
        description: row.description ? String(row.description) : "",
        icon: row.icon ? String(row.icon) : "",
        url: row.url ? String(row.url) : "",
        image: row.image ? String(row.image) : undefined,
      }));
    }
  } catch {
    // empty/broken JSON — assume there are no rows
  }
  return [];
}

function stateDot(state: string): string {
  if (state === "running") return "bg-success";
  if (state === "paused" || state === "restarting") return "bg-warning";
  if (state === "exited" || state === "dead" || state === "created") return "bg-error";
  return "bg-base-content/40";
}

interface StatusRow {
  id: string;
  url: string;
  label: string;
}

/** Editor for the "Uptime" widget's address list. */
function StatusRows({
  form,
  set,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
}) {
  const t = useTranslations();
  let rows: StatusRow[] = [];
  try {
    const parsed = JSON.parse(form.items || "[]");
    if (Array.isArray(parsed)) rows = parsed as StatusRow[];
  } catch {
    rows = [];
  }

  function update(next: StatusRow[]) {
    set("items", JSON.stringify(next));
  }

  function change(id: string, key: "url" | "label", value: string) {
    update(rows.map((row) => (row.id === id ? { ...row, [key]: value } : row)));
  }

  return (
    <div className="flex flex-col gap-2">
      {rows.map((row) => (
        <div key={row.id} className="flex flex-col gap-2 rounded-box border border-base-300 p-2">
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.url")}</span>
            <input
              className={inputClass}
              value={row.url}
              onChange={(e) => change(row.id, "url", e.target.value)}
              required
            />
          </label>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.label")}</span>
            <input
              className={inputClass}
              value={row.label}
              onChange={(e) => change(row.id, "label", e.target.value)}
            />
          </label>
          <button
            type="button"
            className={`${ghostButtonClass} self-end text-error`}
            onClick={() => update(rows.filter((one) => one.id !== row.id))}
          >
            {t("builder.delete")}
          </button>
        </div>
      ))}
      <button
        type="button"
        className={`${ghostButtonClass} self-start`}
        onClick={() => update([...rows, { id: uid(), url: "", label: "" }])}
      >
        {t("field.addLink")}
      </button>
    </div>
  );
}

/** One city from the geocoding search. */
interface PlaceListItem {
  name: string;
  region: string;
  country: string;
  lat: number;
  lon: number;
  timezone?: string;
}

/** "Weather" widget fields: the source, and the place or the Home Assistant entity. */
function WeatherFields({
  form,
  set,
  connections,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
  connections: ConnectionOption[];
}) {
  const t = useTranslations();
  const locale = useLocale();
  const haConnections = connections.filter((c) => c.providerId === "homeassistant");
  const [query, setQuery] = useState("");
  const [places, setPlaces] = useState<PlaceListItem[]>([]);
  const [searching, setSearching] = useState(false);
  /** The label of the chosen city: the field keeps it, and it is not searched for again. */
  const [chosen, setChosen] = useState(form.place);
  const [entities, setEntities] = useState<HaListItem[]>([]);
  const [loadingEntities, setLoadingEntities] = useState(false);

  // The city search is debounced: every keystroke would otherwise be a request.
  useEffect(() => {
    const term = query.trim();
    // A chosen city stays in the field; searching for it again would only reopen the list.
    if (term.length < 2 || term === chosen) {
      setPlaces([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void (async () => {
        setSearching(true);
        try {
          const res = await fetch(
            `/api/weather/geocode?q=${encodeURIComponent(term)}&lang=${locale}`,
          );
          const data = (await res.json()) as { places?: PlaceListItem[] };
          setPlaces(data.places ?? []);
        } catch {
          setPlaces([]);
        } finally {
          setSearching(false);
        }
      })();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [query, chosen, locale]);

  useEffect(() => {
    if (form.source !== "homeassistant" || !form.connectionId) {
      setEntities([]);
      return;
    }
    let active = true;
    setLoadingEntities(true);
    void (async () => {
      try {
        const res = await fetch(
          `/api/homeassistant?connectionId=${encodeURIComponent(form.connectionId)}`,
        );
        const data = (await res.json()) as { entities?: HaListItem[] };
        if (!active) return;
        setEntities((data.entities ?? []).filter((entity) => entity.domain === "weather"));
      } catch {
        if (active) setEntities([]);
      } finally {
        if (active) setLoadingEntities(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [form.source, form.connectionId]);

  /** Picks a city: the coordinates and the label go into the config, and the field keeps the name. */
  function choose(place: PlaceListItem) {
    const label = [place.name, place.region, place.country].filter(Boolean).join(", ");
    set("latitude", String(place.lat));
    set("longitude", String(place.lon));
    set("place", label);
    setQuery(label);
    setChosen(label);
    setPlaces([]);
  }

  return (
    <div className="flex flex-col gap-3">
      <label className={labelClass}>
        <span className="text-base-content/60">{t("weather.view")}</span>
        <select
          className={inputClass}
          value={form.view}
          onChange={(e) => set("view", e.target.value)}
        >
          <option value="large">{t("weather.viewLarge")}</option>
          <option value="small">{t("weather.viewSmall")}</option>
        </select>
      </label>
      <label className={labelClass}>
        <span className="text-base-content/60">{t("weather.unit")}</span>
        <select
          className={inputClass}
          value={form.unit}
          onChange={(e) => set("unit", e.target.value)}
        >
          <option value="c">°C</option>
          <option value="f">°F</option>
        </select>
      </label>
      <label className="flex items-center gap-1.5 text-sm">
        <input
          type="checkbox"
          className="checkbox checkbox-sm"
          checked={form.showTitle !== "false"}
          onChange={(e) => set("showTitle", e.target.checked ? "true" : "false")}
        />
        <span>{t("field.showTitle")}</span>
      </label>

      {/* The source is a choice only when Home Assistant is connected; otherwise Open-Meteo. */}
      {haConnections.length > 0 && (
        <label className={labelClass}>
          <span className="text-base-content/60">{t("weather.source")}</span>
          <select
            className={inputClass}
            value={form.source}
            onChange={(e) => set("source", e.target.value)}
          >
            <option value="openmeteo">{t("weather.sourceOpenMeteo")}</option>
            <option value="homeassistant">{t("weather.sourceHomeAssistant")}</option>
          </select>
        </label>
      )}

      {form.source === "homeassistant" ? (
        <>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.connection")}</span>
            <select
              className={inputClass}
              value={form.connectionId}
              onChange={(e) => set("connectionId", e.target.value)}
            >
              <option value="">{t("field.connectionNone")}</option>
              {haConnections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name ? `${c.name} — ${c.baseUrl}` : c.baseUrl}
                </option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("weather.entity")}</span>
            <select
              className={inputClass}
              value={form.entityId}
              onChange={(e) => set("entityId", e.target.value)}
            >
              <option value="">—</option>
              {entities.map((entity) => (
                <option key={entity.entityId} value={entity.entityId}>
                  {entity.name}
                </option>
              ))}
            </select>
            {loadingEntities && (
              <span className="text-base-content/60 text-xs">{t("common.loading")}</span>
            )}
          </label>
        </>
      ) : (
        <>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("weather.city")}</span>
            <input
              className={inputClass}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("weather.cityPlaceholder")}
            />
          </label>
          {searching && <span className="text-base-content/60 text-xs">{t("common.loading")}</span>}
          {places.length > 0 && (
            <ul className="flex max-h-40 flex-col gap-0.5 overflow-y-auto rounded-box border border-base-300 p-1">
              {places.map((place) => (
                <li key={`${place.name}-${place.lat}-${place.lon}`}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-field px-1 py-1 text-left hover:bg-base-200"
                    // The list must not be replaced before the click lands: the input would blur first.
                    onMouseDown={(event) => {
                      event.preventDefault();
                      choose(place);
                    }}
                  >
                    <span className="min-w-0 flex-1 truncate text-sm">{place.name}</span>
                    <span className="shrink-0 text-base-content/50 text-xs">
                      {[place.region, place.country].filter(Boolean).join(", ")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {form.place && (
            <span className="text-base-content/60 text-xs">
              {t("weather.chosen", { place: form.place })}
            </span>
          )}
        </>
      )}

      <label className={labelClass}>
        <span className="text-base-content/60">{t("field.label")}</span>
        <input
          className={inputClass}
          value={form.title}
          onChange={(e) => set("title", e.target.value)}
        />
      </label>
    </div>
  );
}

/** A standalone finapp block widget's fields: just the connection, the caption and its toggle. */
function FinappBlockFields({
  form,
  set,
  connections,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
  connections: ConnectionOption[];
}) {
  const t = useTranslations();
  const finappConnections = connections.filter((c) => c.providerId === "finapp");

  return (
    <div className="flex flex-col gap-3">
      <label className={labelClass}>
        <span className="text-base-content/60">{t("field.connection")}</span>
        <select
          className={inputClass}
          value={form.connectionId}
          onChange={(e) => set("connectionId", e.target.value)}
        >
          <option value="">{t("field.connectionNone")}</option>
          {finappConnections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name ? `${c.name} — ${c.baseUrl}` : c.baseUrl}
            </option>
          ))}
        </select>
      </label>
      {finappConnections.length === 0 && (
        <p className="text-base-content/60 text-xs">{t("finapp.noConnection")}</p>
      )}

      <label className={labelClass}>
        <span className="text-base-content/60">{t("field.label")}</span>
        <input
          className={inputClass}
          value={form.title}
          onChange={(e) => set("title", e.target.value)}
        />
      </label>
      <label className="flex items-center gap-1.5 text-sm">
        <input
          type="checkbox"
          className="checkbox checkbox-sm"
          checked={form.showTitle !== "false"}
          onChange={(e) => set("showTitle", e.target.checked ? "true" : "false")}
        />
        <span>{t("field.showTitle")}</span>
      </label>
    </div>
  );
}

/** One Home Assistant entity, as the picker lists it. */
interface HaListItem {
  entityId: string;
  name: string;
  domain: string;
}

/**
 * The catalogue of one Home Assistant connection, fetched live: the pickers below offer only the
 * devices this Home Assistant actually has, filtered to the domains each widget works with.
 */
function useHaCatalogue(connectionId: string) {
  const t = useTranslations();
  const [available, setAvailable] = useState<HaListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reload on connection change
  useEffect(() => {
    if (!connectionId) {
      setAvailable([]);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const res = await fetch(
          `/api/homeassistant?connectionId=${encodeURIComponent(connectionId)}`,
        );
        const data = (await res.json()) as { entities?: HaListItem[] };
        if (!active) return;
        if (!res.ok) {
          setError(t("common.genericError"));
          setAvailable([]);
          return;
        }
        setAvailable(data.entities ?? []);
      } catch {
        if (active) setError(t("common.genericError"));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [connectionId]);

  return { available, loading, error };
}

/** The connection select of the Home Assistant fields, with its hint when there is none. */
function HaConnectionField({
  form,
  set,
  connections,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
  connections: ConnectionOption[];
}) {
  const t = useTranslations();
  const haConnections = connections.filter((c) => c.providerId === "homeassistant");
  return (
    <>
      <label className={labelClass}>
        <span className="text-base-content/60">{t("field.connection")}</span>
        <select
          className={inputClass}
          value={form.connectionId}
          onChange={(e) => set("connectionId", e.target.value)}
        >
          <option value="">{t("field.connectionNone")}</option>
          {haConnections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name ? `${c.name} — ${c.baseUrl}` : c.baseUrl}
            </option>
          ))}
        </select>
      </label>
      {haConnections.length === 0 && (
        <p className="text-base-content/60 text-xs">{t("homeassistant.noConnection")}</p>
      )}
    </>
  );
}

/** The caption (the label and its toggle) of a Home Assistant widget. */
function HaTitleFields({
  form,
  set,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
}) {
  const t = useTranslations();
  return (
    <>
      <label className={labelClass}>
        <span className="text-base-content/60">{t("field.label")}</span>
        <input
          className={inputClass}
          value={form.title}
          onChange={(e) => set("title", e.target.value)}
        />
      </label>
      <label className="flex items-center gap-1.5 text-sm">
        <input
          type="checkbox"
          className="checkbox checkbox-sm"
          checked={form.showTitle !== "false"}
          onChange={(e) => set("showTitle", e.target.checked ? "true" : "false")}
        />
        <span>{t("field.showTitle")}</span>
      </label>
    </>
  );
}

/** Numbers or a chart: the resources select of a sensor-bearing Home Assistant widget. */
function HaResourcesField({
  form,
  set,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
}) {
  const t = useTranslations();
  return (
    <label className={labelClass}>
      <span className="text-base-content/60">{t("homeassistant.resources")}</span>
      <select
        className={inputClass}
        value={form.resources}
        onChange={(e) => set("resources", e.target.value)}
      >
        <option value="numbers">{t("homeassistant.numbers")}</option>
        <option value="charts">{t("homeassistant.charts")}</option>
      </select>
    </label>
  );
}

/** One device to control or read: a select of the devices Home Assistant has, by domain kind. */
function HaSingleFields({
  form,
  set,
  connections,
  filter,
  resources = false,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
  connections: ConnectionOption[];
  filter: (entity: HaListItem) => boolean;
  resources?: boolean;
}) {
  const t = useTranslations();
  const { available, loading, error } = useHaCatalogue(form.connectionId);
  const offered = available.filter(filter);

  return (
    <div className="flex flex-col gap-3">
      <HaConnectionField form={form} set={set} connections={connections} />

      <label className={labelClass}>
        <span className="text-base-content/60">{t("field.entity")}</span>
        <select
          className={inputClass}
          value={form.entity}
          onChange={(e) => set("entity", e.target.value)}
        >
          <option value="">{t("field.entity")}</option>
          {offered.map((entity) => (
            <option key={entity.entityId} value={entity.entityId}>
              {entity.name} · {entity.domain}
            </option>
          ))}
        </select>
      </label>
      {loading && <span className="text-base-content/60 text-xs">{t("common.loading")}</span>}
      {error && <span className="text-error text-xs">{error}</span>}
      {!loading && Boolean(form.connectionId) && offered.length === 0 && (
        <p className="text-base-content/60 text-xs">{t("homeassistant.none")}</p>
      )}

      {resources && <HaResourcesField form={form} set={set} />}
      <HaTitleFields form={form} set={set} />
    </div>
  );
}

/** Several devices to show: the searchable checklist, filtered to the domains asked for. */
function HaMultiFields({
  form,
  set,
  connections,
  filter,
  resources = false,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
  connections: ConnectionOption[];
  filter: (entity: HaListItem) => boolean;
  resources?: boolean;
}) {
  const t = useTranslations();
  const { available, loading, error } = useHaCatalogue(form.connectionId);
  const [query, setQuery] = useState("");

  const selected = form.entities ? form.entities.split(",").filter(Boolean) : [];

  function toggle(entityId: string) {
    const next = selected.includes(entityId)
      ? selected.filter((id) => id !== entityId)
      : [...selected, entityId];
    set("entities", next.join(","));
  }

  const term = query.trim().toLowerCase();
  const offered = available.filter(filter);
  const shown = term
    ? offered.filter(
        (entity) =>
          entity.name.toLowerCase().includes(term) || entity.entityId.toLowerCase().includes(term),
      )
    : offered;

  return (
    <div className="flex flex-col gap-3">
      <HaConnectionField form={form} set={set} connections={connections} />
      {resources && <HaResourcesField form={form} set={set} />}
      <HaTitleFields form={form} set={set} />
      <label className="flex items-center gap-1.5 text-sm">
        <input
          type="checkbox"
          className="checkbox checkbox-sm"
          checked={form.groupByDomain === "true"}
          onChange={(e) => set("groupByDomain", e.target.checked ? "true" : "false")}
        />
        <span>{t("homeassistant.groupByDomain")}</span>
      </label>

      {form.connectionId && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-base-content/60 text-sm">{t("homeassistant.devices")}</span>
            <span className="text-base-content/60 text-xs">
              {t("homeassistant.selected", { count: selected.length })}
            </span>
          </div>
          <input
            className={inputClass}
            placeholder={t("homeassistant.search")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {loading && <span className="text-base-content/60 text-xs">{t("common.loading")}</span>}
          {error && <span className="text-error text-xs">{error}</span>}
          <ul className="flex max-h-64 flex-col gap-0.5 overflow-y-auto rounded-box border border-base-300 p-1">
            {shown.map((entity) => (
              <li key={entity.entityId}>
                <label className="flex cursor-pointer items-center gap-2 rounded-field px-1 py-1 hover:bg-base-200">
                  <input
                    type="checkbox"
                    className="checkbox checkbox-sm"
                    checked={selected.includes(entity.entityId)}
                    onChange={() => toggle(entity.entityId)}
                  />
                  <span className="min-w-0 flex-1 truncate text-sm">{entity.name}</span>
                  <span className="shrink-0 text-base-content/50 text-xs">{entity.domain}</span>
                </label>
              </li>
            ))}
            {!loading && shown.length === 0 && (
              <li className="px-1 py-1 text-base-content/60 text-xs">{t("homeassistant.none")}</li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

/** "homeassistant-switch" fields: one control device. */
function HaSwitchFields({
  form,
  set,
  connections,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
  connections: ConnectionOption[];
}) {
  return (
    <HaSingleFields
      form={form}
      set={set}
      connections={connections}
      filter={(entity) => isHaControlDomain(entity.domain)}
    />
  );
}

/** "homeassistant-sensor" fields: one sensor, numbers or a chart. */
function HaSensorFields({
  form,
  set,
  connections,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
  connections: ConnectionOption[];
}) {
  return (
    <HaSingleFields
      form={form}
      set={set}
      connections={connections}
      filter={(entity) => isHaSensorDomain(entity.domain)}
      resources
    />
  );
}

/** "homeassistant-camera" fields: one camera. */
function HaCameraFields({
  form,
  set,
  connections,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
  connections: ConnectionOption[];
}) {
  return (
    <HaSingleFields
      form={form}
      set={set}
      connections={connections}
      filter={(entity) => isHaCameraDomain(entity.domain)}
    />
  );
}

/** "homeassistant-list" fields: several devices as rows, sensors optionally with a mini-chart. */
function HaListFields({
  form,
  set,
  connections,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
  connections: ConnectionOption[];
}) {
  return (
    <HaMultiFields
      form={form}
      set={set}
      connections={connections}
      filter={(entity) => isHaPickableDomain(entity.domain)}
      resources
    />
  );
}

/** "homeassistant-icons" fields: several devices as tiles. */
function HaIconsFields({
  form,
  set,
  connections,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
  connections: ConnectionOption[];
}) {
  return (
    <HaMultiFields
      form={form}
      set={set}
      connections={connections}
      filter={(entity) => isHaPickableDomain(entity.domain) || isHaCameraDomain(entity.domain)}
      resources
    />
  );
}

/** "Containers" widget fields: connection, mode and container selection with icons. */
function ContainerFields({
  form,
  set,
  connections,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
  connections: ConnectionOption[];
}) {
  const t = useTranslations();
  const dockerConnections = connections.filter(
    (c) => c.providerId === "docker" || c.providerId === AGENT_PROVIDER_ID,
  );
  const [rows, setRows] = useState<ContainerRow[]>(() => parseRows(form.items));
  const [available, setAvailable] = useState<ContainerListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  function commit(next: ContainerRow[]) {
    rowsRef.current = next;
    setRows(next);
    set("items", JSON.stringify(next));
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: reload on connection change
  useEffect(() => {
    if (!form.connectionId) {
      setAvailable([]);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const res = await fetch("/api/docker", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ connectionId: form.connectionId, op: "list" }),
        });
        const data = (await res.json()) as { containers?: ContainerListItem[]; message?: string };
        if (!active) return;
        if (!res.ok) {
          setError(data.message ?? t("common.genericError"));
          setAvailable([]);
          return;
        }
        setAvailable(data.containers ?? []);
      } catch {
        if (active) setError(t("common.genericError"));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [form.connectionId]);

  /** Downloads the guessed selfh.st icon and inserts it into the row. */
  async function autoIcon(id: string, image: string) {
    const ref = guessIconRef(image);
    if (!ref) return;
    try {
      const res = await fetch("/api/icons", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ image }),
      });
      const data = (await res.json()) as { url?: string };
      if (!res.ok || !data.url) return;
      commit(rowsRef.current.map((r) => (r.id === id ? { ...r, icon: data.url as string } : r)));
    } catch {
      // icon not found — the user will pick one manually
    }
  }

  function toggle(container: ContainerListItem) {
    const id = container.name || container.id;
    const single = form.mode !== "grid";
    const exists = rowsRef.current.find((r) => r.id === id);
    if (exists) {
      commit(single ? [] : rowsRef.current.filter((r) => r.id !== id));
      return;
    }
    const row: ContainerRow = {
      id,
      name: container.name,
      description: "",
      icon: "",
      url: "",
      image: container.image,
    };
    commit(single ? [row] : [...rowsRef.current, row]);
    void autoIcon(id, container.image);
  }

  const selectedIds = new Set(rows.map((r) => r.id));

  return (
    <div className="flex flex-col gap-3">
      <label className={labelClass}>
        <span className="text-base-content/60">{t("container.dockerConnection")}</span>
        <select
          className={inputClass}
          value={form.connectionId}
          onChange={(e) => set("connectionId", e.target.value)}
        >
          <option value="">{t("field.connectionNone")}</option>
          {dockerConnections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name ? `${c.name} — ${c.baseUrl}` : c.baseUrl}
            </option>
          ))}
        </select>
      </label>
      {dockerConnections.length === 0 && (
        <p className="text-base-content/60 text-xs">{t("container.dockerConnectionHint")}</p>
      )}
      <label className={labelClass}>
        <span className="text-base-content/60">{t("field.label")}</span>
        <input
          className={inputClass}
          value={form.title}
          onChange={(e) => set("title", e.target.value)}
        />
      </label>
      <label className="flex items-center gap-1.5 text-sm">
        <input
          type="checkbox"
          className="checkbox checkbox-sm"
          checked={form.showTitle !== "false"}
          onChange={(e) => set("showTitle", e.target.checked ? "true" : "false")}
        />
        <span>{t("field.showTitle")}</span>
      </label>

      <label className={labelClass}>
        <span className="text-base-content/60">{t("container.mode")}</span>
        <select
          className={inputClass}
          value={form.mode}
          onChange={(e) => set("mode", e.target.value)}
        >
          <option value="single">{t("container.modeSingle")}</option>
          <option value="grid">{t("container.modeGrid")}</option>
        </select>
      </label>

      <label className={labelClass}>
        <span className="text-base-content/60">{t("container.resources")}</span>
        <select
          className={inputClass}
          value={form.resources}
          onChange={(e) => set("resources", e.target.value)}
        >
          <option value="numbers">{t("container.numbers")}</option>
          <option value="charts">{t("container.charts")}</option>
        </select>
      </label>

      {rows.length > 0 && (
        <div className="flex flex-col gap-2">
          {rows.map((row) => (
            <div
              key={row.id}
              className="flex flex-col gap-2 rounded-box border border-base-300 p-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-sm">{row.name || row.id}</span>
                <button
                  type="button"
                  className={`${ghostButtonClass} text-error`}
                  onClick={() => commit(rowsRef.current.filter((r) => r.id !== row.id))}
                >
                  {t("builder.delete")}
                </button>
              </div>
              <label className={labelClass}>
                <span className="text-base-content/60">{t("container.name")}</span>
                <input
                  className={inputClass}
                  value={row.name}
                  onChange={(e) =>
                    commit(
                      rowsRef.current.map((r) =>
                        r.id === row.id ? { ...r, name: e.target.value } : r,
                      ),
                    )
                  }
                />
              </label>
              <label className={labelClass}>
                <span className="text-base-content/60">{t("container.description")}</span>
                <input
                  className={inputClass}
                  value={row.description}
                  onChange={(e) =>
                    commit(
                      rowsRef.current.map((r) =>
                        r.id === row.id ? { ...r, description: e.target.value } : r,
                      ),
                    )
                  }
                />
              </label>
              <label className={labelClass}>
                <span className="text-base-content/60">{t("container.webUi")}</span>
                <input
                  className={inputClass}
                  placeholder="https://…"
                  value={row.url}
                  onChange={(e) =>
                    commit(
                      rowsRef.current.map((r) =>
                        r.id === row.id ? { ...r, url: e.target.value } : r,
                      ),
                    )
                  }
                />
              </label>
              <div className={labelClass}>
                <span className="text-base-content/60">{t("field.icon")}</span>
                <IconPicker
                  value={row.icon}
                  query={guessIconRef(row.image ?? row.name)}
                  onChange={(url) =>
                    commit(rowsRef.current.map((r) => (r.id === row.id ? { ...r, icon: url } : r)))
                  }
                />
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-1">
        <span className="text-base-content/60 text-xs">
          {loading ? t("common.loading") : t("container.containers")}
        </span>
        {error && <span className="text-error text-xs">{error}</span>}
        {!loading && !error && form.connectionId && available.length === 0 && (
          <span className="text-base-content/60 text-xs">{t("container.noContainersFound")}</span>
        )}
        <ul className="flex max-h-52 flex-col gap-1 overflow-y-auto">
          {available.map((c) => {
            const id = c.name || c.id;
            const selected = selectedIds.has(id);
            return (
              <li key={c.id}>
                <button
                  type="button"
                  className={`flex w-full items-center gap-2 rounded-field px-2 py-1 text-left text-sm hover:bg-base-200 ${selected ? "bg-base-200" : ""}`}
                  onClick={() => toggle(c)}
                >
                  <span
                    className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${stateDot(c.state)}`}
                  />
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  <span className="shrink-0 text-base-content/50 text-xs">{c.state}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
