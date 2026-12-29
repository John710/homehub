"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { IconPicker } from "@/components/icon-picker";
import { ImageField } from "@/components/image-field";
import { Modal } from "@/components/modal";
import { useConfirm } from "@/components/providers/confirm-provider";
import {
  CONTAINER_SERVICE_FIELDS,
  CONTAINER_SERVICE_LIMIT,
  type ContainerService,
  containerServiceSchema,
  detectContainerService,
  readLegacyContainerService,
} from "@/lib/container-service";
import { isHaPickableDomain } from "@/lib/homeassistant";
import { AGENT_PROVIDER_ID, INFRA_PROVIDERS } from "@/lib/infra";
import { guessIconRef } from "@/lib/selfhst";
import {
  UPTIME_DEFAULT_INTERVAL,
  UPTIME_MAX_INTERVAL,
  UPTIME_MAX_RETRIES,
  UPTIME_METHODS,
} from "@/lib/uptime";
import {
  buildConfig,
  type ContainerRow,
  editorRowId,
  initialForm,
  type StatusRow,
} from "@/lib/widget-form";
import { defaultWidgetConfig, type WidgetData, type WidgetType } from "@/lib/widgets";
import type { ConnectionOption } from "./grid-board";
import {
  HaCameraFields,
  HaEntityChecklist,
  HaIconsFields,
  HaListFields,
  HaSensorFields,
  HaSwitchFields,
  readHaEntityLabelsFromForm,
} from "./homeassistant-fields";

import { ClockFields, WeatherFields } from "./location-fields";

const inputClass = "input w-full";
const textareaClass = "textarea w-full";
const labelClass = "flex flex-col gap-1 text-sm";
const buttonClass = "btn btn-primary";
const ghostButtonClass = "btn btn-ghost btn-sm";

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
      if (effectiveType === "container" || effectiveType.startsWith("homeassistant-")) {
        const labels = readHaEntityLabelsFromForm(event.currentTarget);
        if (labels !== undefined) {
          if (effectiveType === "container") {
            const service = containerServiceSchema.safeParse(config.service);
            if (service.success && service.data.provider === "homeassistant") {
              config.service = { ...service.data, entityLabels: labels };
            }
          } else {
            config.entityLabels = labels;
          }
        }
      }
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
    <Modal
      title={t("builder.edit")}
      size={effectiveType === "note" ? "lg" : "md"}
      onClose={() => void requestClose()}
    >
      <form onSubmit={save} className="flex flex-col gap-3">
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
    </Modal>
  );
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
          onClick={() => update([...rows, { id: editorRowId(), text: "", done: false }])}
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
            { id: editorRowId(), url: "", title: "", icon: "", group: "", showStatus: "inherit" },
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
  const famileeConnections = connections.filter((c) => c.providerId === "familee");
  const proxmoxConnections = connections.filter((c) => c.providerId === "proxmox");
  const openwrtConnections = connections.filter((c) => c.providerId === "openwrt");
  const xuiConnections = connections.filter((c) => c.providerId === "3x-ui");
  const hostConnections = connections.filter((c) => c.providerId === AGENT_PROVIDER_ID);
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
          <ProviderConnectionSelect
            providerId="anchor"
            hintKey="anchor.addConnectionHint"
            form={form}
            set={set}
            connections={connections}
          />
          <AnchorNoteSelect form={form} set={set} />
          <ProxmoxTitleFields form={form} set={set} />
        </>
      );
    case "note-add":
      return (
        <>
          <ProviderConnectionSelect
            providerId="anchor"
            hintKey="anchor.addConnectionHint"
            form={form}
            set={set}
            connections={connections}
          />
          <ProxmoxTitleFields form={form} set={set} />
        </>
      );
    case "checklist":
      return <ChecklistFields form={form} set={set} />;
    case "clock":
      return <ClockFields form={form} set={set} />;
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
          <ProviderConnectionSelect
            providerId="speedtest-tracker"
            hintKey="speedtest.addConnectionHint"
            form={form}
            set={set}
            connections={connections}
          />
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
    case "adguard":
      return (
        <>
          <ProviderConnectionSelect
            providerId="adguard"
            hintKey="adguard.addConnectionHint"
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
    case "fitapp":
      return (
        <FinappBlockFields form={form} set={set} connections={connections} provider="fitapp" />
      );
    default:
      return null;
  }
}

/** The Anchor note picker for the display widget's editor: lists the connection's notes. */
function AnchorNoteSelect({
  form,
  set,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
}) {
  const t = useTranslations();
  const [notes, setNotes] = useState<Array<{ id: string; title: string }>>([]);
  const [failed, setFailed] = useState(false);
  const connectionId = form.connectionId ?? "";

  useEffect(() => {
    if (!connectionId) {
      setNotes([]);
      setFailed(false);
      return;
    }
    let alive = true;
    void fetch(`/api/anchor?connectionId=${encodeURIComponent(connectionId)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error("failed");
        return res.json() as Promise<{ notes?: Array<{ id: string; title: string }> }>;
      })
      .then((data) => {
        if (!alive) return;
        setNotes(Array.isArray(data.notes) ? data.notes : []);
        setFailed(false);
      })
      .catch(() => {
        if (alive) {
          setNotes([]);
          setFailed(true);
        }
      });
    return () => {
      alive = false;
    };
  }, [connectionId]);

  if (!connectionId) return null;
  return (
    <label className={labelClass}>
      <span className="text-base-content/60">{t("anchor.pickNote")}</span>
      <select
        className={inputClass}
        value={form.noteId ?? ""}
        onChange={(e) => set("noteId", e.target.value)}
      >
        <option value="">{t("anchor.pickNote")}</option>
        {notes.map((note) => (
          <option key={note.id} value={note.id}>
            {note.title.trim() || note.id}
          </option>
        ))}
      </select>
      {failed ? (
        <span className="text-error text-xs">{t("anchor.notesUnavailable")}</span>
      ) : (
        notes.length === 0 && (
          <span className="text-base-content/60 text-xs">{t("anchor.noNotes")}</span>
        )
      )}
    </label>
  );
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

  function change(id: string, fields: Partial<StatusRow>) {
    update(rows.map((row) => (row.id === id ? { ...row, ...fields } : row)));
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
              onChange={(e) => change(row.id, { url: e.target.value })}
              required
            />
          </label>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.label")}</span>
            <input
              className={inputClass}
              value={row.label}
              onChange={(e) => change(row.id, { label: e.target.value })}
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className={labelClass}>
              <span className="text-base-content/60">{t("status.intervalMinutes")}</span>
              <input
                className={inputClass}
                type="number"
                min={1}
                max={UPTIME_MAX_INTERVAL}
                required
                value={row.intervalMinutes ?? UPTIME_DEFAULT_INTERVAL}
                onChange={(e) => change(row.id, { intervalMinutes: e.target.value })}
              />
            </label>
            <label className={labelClass}>
              <span className="text-base-content/60">{t("status.retries")}</span>
              <input
                className={inputClass}
                type="number"
                min={0}
                max={UPTIME_MAX_RETRIES}
                required
                value={row.retries ?? 0}
                onChange={(e) => change(row.id, { retries: e.target.value })}
              />
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={row.paused ?? false}
              onChange={(e) => change(row.id, { paused: e.target.checked })}
            />
            {t("status.maintenancePause")}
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
        onClick={() => update([...rows, { id: editorRowId(), url: "", label: "" }])}
      >
        {t("field.addLink")}
      </button>
    </div>
  );
}

/** A standalone finapp block widget's fields: just the connection, the caption and its toggle. */
function FinappBlockFields({
  form,
  set,
  connections,
  provider = "finapp",
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
  connections: ConnectionOption[];
  provider?: "finapp" | "fitapp";
}) {
  const t = useTranslations();
  const providerConnections = connections.filter((c) => c.providerId === provider);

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
          {providerConnections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name ? `${c.name} — ${c.baseUrl}` : c.baseUrl}
            </option>
          ))}
        </select>
      </label>
      {providerConnections.length === 0 && (
        <p className="text-base-content/60 text-xs">{t(`${provider}.noConnection`)}</p>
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
      if (single) {
        set("service", "null");
        set("legacyServices", "[]");
      }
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
    if (single) {
      set("service", "null");
      set("legacyServices", "[]");
    }
    commit(single ? [row] : [...rowsRef.current, row]);
    void autoIcon(id, container.image);
  }

  const selectedIds = new Set(rows.map((r) => r.id));

  const target = rows[0];
  const image = available.find(
    (container) => container.id === target?.id || container.name === target?.id,
  )?.image;
  const provider = image && form.mode !== "grid" ? detectContainerService(image) : undefined;
  const parsed = containerServiceSchema.safeParse(JSON.parse(form.service || "null"));
  const currentService =
    parsed.success && parsed.data.provider === provider ? parsed.data : undefined;
  const legacy =
    provider && !currentService
      ? readLegacyContainerService(JSON.parse(form.legacyServices || "[]"), provider)
      : undefined;

  useEffect(() => {
    if (legacy && provider) {
      set("service", JSON.stringify(legacy));
      set("legacyServices", "[]");
    }
  }, [legacy, provider, set]);

  return (
    <div className="flex flex-col gap-3">
      <label className={labelClass}>
        <span className="text-base-content/60">{t("container.dockerConnection")}</span>
        <select
          className={inputClass}
          value={form.connectionId}
          onChange={(e) => {
            setAvailable([]);
            commit([]);
            set("service", "null");
            set("legacyServices", "[]");
            set("connectionId", e.target.value);
          }}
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
      {provider && target && (
        <fieldset className="flex min-w-0 flex-col gap-2 rounded-box border border-base-300 p-2.5">
          <legend className="px-1 font-medium text-sm">
            {t("container.serviceSummary")} ·{" "}
            {INFRA_PROVIDERS.find((item) => item.id === provider)?.name ?? provider}
          </legend>
          <label className={labelClass}>
            <span className="text-base-content/60">{t("field.connection")}</span>
            <select
              className={inputClass}
              value={(currentService ?? legacy)?.connectionId ?? ""}
              onChange={(event) => {
                const connectionId = event.target.value;
                const service: ContainerService | null = connectionId
                  ? provider === "homeassistant"
                    ? { provider, connectionId, entityIds: [] }
                    : { provider, connectionId }
                  : null;
                set("service", JSON.stringify(service));
                set("legacyServices", "[]");
              }}
            >
              <option value="">{t("field.connectionNone")}</option>
              {connections
                .filter((connection) => connection.providerId === provider)
                .map((connection) => (
                  <option key={connection.id} value={connection.id}>
                    {connection.name
                      ? `${connection.name} — ${connection.baseUrl}`
                      : connection.baseUrl}
                  </option>
                ))}
            </select>
          </label>
          {currentService && currentService.provider !== "homeassistant" && (
            <ContainerMetricFields
              service={currentService}
              onChange={(fields) => set("service", JSON.stringify({ ...currentService, fields }))}
            />
          )}
          {currentService?.provider === "homeassistant" && (
            <>
              <p className="text-base-content/65 text-xs">{t("container.serviceDevicesHint")}</p>
              <HaEntityChecklist
                key={currentService.connectionId}
                connectionId={currentService.connectionId}
                selected={currentService.entityIds}
                onChange={(entityIds, entityLabels) =>
                  set("service", JSON.stringify({ ...currentService, entityIds, entityLabels }))
                }
                labels={currentService.entityLabels ?? {}}
                filter={(entity) => isHaPickableDomain(entity.domain)}
                limit={CONTAINER_SERVICE_LIMIT}
              />
            </>
          )}
        </fieldset>
      )}
    </div>
  );
}

function ContainerMetricFields({
  service,
  onChange,
}: {
  service: Exclude<ContainerService, { provider: "homeassistant" }>;
  onChange: (fields: string[]) => void;
}) {
  const t = useTranslations("container");
  const fields: readonly string[] = CONTAINER_SERVICE_FIELDS[service.provider];
  const selected = service.fields ?? fields;
  return (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="mb-1 text-base-content/65 text-xs">{t("serviceFieldSelection")}</legend>
      {fields.map((field) => (
        <label
          key={field}
          className="flex items-center gap-1.5 rounded-field bg-base-200/50 px-2 py-1 text-sm"
        >
          <input
            type="checkbox"
            className="checkbox checkbox-sm"
            checked={selected.includes(field)}
            disabled={!selected.includes(field) && selected.length >= CONTAINER_SERVICE_LIMIT}
            onChange={(event) => {
              const next = new Set(selected);
              if (event.target.checked) next.add(field);
              else next.delete(field);
              onChange(fields.filter((name) => next.has(name)));
            }}
          />
          {t(`serviceFields.${field}`)}
        </label>
      ))}
    </fieldset>
  );
}
