"use client";

/** Location editor sections share cancellable geocoding and keyboard-accessible suggestions. */
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { cityFromZone } from "@/lib/time";
import { type CityPlace, useCitySearch } from "@/lib/use-city-search";
import type { ConnectionOption } from "./grid-board";
import type { HaListItem } from "./homeassistant-fields";

const inputClass = "input w-full";
const labelClass = "flex flex-col gap-1 text-sm";

function CitySuggestions({
  places,
  onChoose,
}: {
  places: CityPlace[];
  onChoose: (place: CityPlace) => void;
}) {
  if (!places.length) return null;
  return (
    <ul className="flex max-h-40 flex-col gap-0.5 overflow-y-auto rounded-box border border-base-300 p-1">
      {places.map((place) => (
        <li key={`${place.name}-${place.lat}-${place.lon}`}>
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-field px-1 py-1 text-left hover:bg-base-200"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onChoose(place)}
          >
            <span className="min-w-0 flex-1 truncate text-sm">{place.name}</span>
            <span className="shrink-0 text-base-content/50 text-xs">
              {[place.region, place.country].filter(Boolean).join(", ")}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function ClockFields({
  form,
  set,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [zones, setZones] = useState<string[]>([]);
  useEffect(() => {
    const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
    if (intl.supportedValuesOf) setZones(intl.supportedValuesOf("timeZone"));
  }, []);

  const {
    query: cityQuery,
    setQuery: setCityQuery,
    places: cityPlaces,
    searching: citySearching,
    chooseLabel,
  } = useCitySearch(form.place || "", locale);
  function chooseCity(place: CityPlace) {
    const label = [place.name, place.region, place.country].filter(Boolean).join(", ");
    set("place", label);
    if (place.timezone) set("tz", place.timezone);
    chooseLabel(label);
  }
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
      {citySearching && <span className="text-base-content/60 text-xs">{t("common.loading")}</span>}
      <CitySuggestions places={cityPlaces} onChoose={chooseCity} />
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
            chooseLabel("");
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
}

/** "Weather" widget fields: the source, and the place or the Home Assistant entity. */
export function WeatherFields({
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
  const { query, setQuery, places, searching, chooseLabel } = useCitySearch(
    form.place || "",
    locale,
    form.source !== "homeassistant",
  );
  const [entities, setEntities] = useState<HaListItem[]>([]);
  const [loadingEntities, setLoadingEntities] = useState(false);

  useEffect(() => {
    if (form.source !== "homeassistant" || !form.connectionId) {
      setEntities([]);
      setLoadingEntities(false);
      return;
    }
    let active = true;
    const controller = new AbortController();
    setEntities([]);
    setLoadingEntities(true);
    void (async () => {
      try {
        const res = await fetch(
          `/api/homeassistant?connectionId=${encodeURIComponent(form.connectionId)}`,
          { signal: controller.signal },
        );
        if (!res.ok) throw new Error("Weather entity request failed");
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
      controller.abort();
    };
  }, [form.source, form.connectionId]);

  /** Picks a city: the coordinates and the label go into the config, and the field keeps the name. */
  function choose(place: CityPlace) {
    const label = [place.name, place.region, place.country].filter(Boolean).join(", ");
    set("latitude", String(place.lat));
    set("longitude", String(place.lon));
    set("place", label);
    chooseLabel(label);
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
          <CitySuggestions places={places} onChoose={choose} />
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
