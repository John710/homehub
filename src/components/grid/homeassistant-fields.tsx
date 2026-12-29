"use client";

/** Home Assistant editor fields share one catalogue, selection and caption implementation. */
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import {
  isHaCameraDomain,
  isHaControlDomain,
  isHaPickableDomain,
  isHaSensorDomain,
  readHaEntityLabels,
} from "@/lib/homeassistant";
import type { ConnectionOption } from "./grid-board";

const inputClass = "input w-full";
const labelClass = "flex flex-col gap-1 text-sm";
const entityLabelPrefix = "ha-entity-label:";

export function readHaEntityLabelsFromForm(
  form: HTMLFormElement,
): Record<string, string> | undefined {
  const values = [...new FormData(form)].filter(([name]) => name.startsWith(entityLabelPrefix));
  if (values.length === 0) return undefined;
  return Object.fromEntries(
    values.flatMap(([name, value]) => {
      const label = typeof value === "string" ? value.trim() : "";
      return label ? [[name.slice(entityLabelPrefix.length), label]] : [];
    }),
  );
}

/** One Home Assistant entity, as the picker lists it. */
export interface HaListItem {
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
          onChange={(e) => {
            set("entity", e.target.value);
            set("entityLabels", "");
          }}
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

      <HaEntityLabelFields
        key={form.connectionId}
        selected={form.entity ? [form.entity] : []}
        available={available}
        labels={readHaEntityLabels(JSON.parse(form.entityLabels || "{}"))}
      />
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
  const selected = form.entities ? form.entities.split(",").filter(Boolean) : [];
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
        <HaEntityChecklist
          key={form.connectionId}
          connectionId={form.connectionId}
          selected={selected}
          onChange={(ids, labels) => {
            set("entities", ids.join(","));
            set("entityLabels", JSON.stringify(labels));
          }}
          labels={readHaEntityLabels(JSON.parse(form.entityLabels || "{}"))}
          filter={filter}
        />
      )}
    </div>
  );
}

/** Searchable entity picker shared by dashboard cards and container summaries. */
export function HaEntityChecklist({
  connectionId,
  selected,
  onChange,
  filter,
  labels,
  limit = Number.POSITIVE_INFINITY,
}: {
  connectionId: string;
  selected: string[];
  onChange: (selected: string[], labels: Record<string, string>) => void;
  filter: (entity: HaListItem) => boolean;
  limit?: number;
  labels: Record<string, string>;
}) {
  const t = useTranslations();
  const { available, loading, error } = useHaCatalogue(connectionId);
  const [query, setQuery] = useState("");

  function toggle(entityId: string) {
    if (selected.includes(entityId)) {
      const next = { ...labels };
      delete next[entityId];
      onChange(
        selected.filter((id) => id !== entityId),
        next,
      );
    } else if (selected.length < limit) {
      onChange([...selected, entityId], labels);
    }
  }

  const term = query.trim().toLowerCase();
  const offered = available.filter(filter);
  const matching = term
    ? offered.filter(
        (entity) =>
          entity.name.toLowerCase().includes(term) || entity.entityId.toLowerCase().includes(term),
      )
    : offered;
  const byId = new Map(matching.map((entity) => [entity.entityId, entity]));
  const shown = [
    ...selected.flatMap((id) => byId.get(id) ?? []),
    ...matching.filter((entity) => !selected.includes(entity.entityId)),
  ];

  return (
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
                disabled={selected.length >= limit && !selected.includes(entity.entityId)}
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
      <HaEntityLabelFields selected={selected} available={available} labels={labels} />
    </div>
  );
}

function HaEntityLabelFields({
  selected,
  available,
  labels,
}: {
  selected: string[];
  available: HaListItem[];
  labels: Record<string, string>;
}) {
  const t = useTranslations("homeassistant");
  if (selected.length === 0) return null;
  const names = new Map(available.map((entity) => [entity.entityId, entity.name]));
  return (
    <fieldset className="flex min-w-0 flex-col gap-2 rounded-box border border-base-300 p-2">
      <legend className="px-1 text-sm">{t("selectedDevices")}</legend>
      {selected.map((id) => {
        const name = names.get(id) ?? id;
        return (
          <label key={id} className={labelClass} title={id}>
            <span className="truncate text-base-content/65 text-xs">{name}</span>
            <input
              className={inputClass}
              aria-label={t("deviceLabel", { name })}
              placeholder={name}
              maxLength={120}
              name={`${entityLabelPrefix}${id}`}
              defaultValue={labels[id] ?? ""}
            />
          </label>
        );
      })}
    </fieldset>
  );
}

/** "homeassistant-switch" fields: one control device. */
export function HaSwitchFields({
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
export function HaSensorFields({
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
export function HaCameraFields({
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
export function HaListFields({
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
export function HaIconsFields({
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
