"use client";

/**
 * HomeHub — the standalone Home Assistant widgets, one per arrangement of the devices:
 *
 *   · switch — one control entity, shown large with the controls its domain offers (a light's
 *     brightness slider, a cover's position, a climate's target temperature, a media player's
 *     transport and volume, a lock's button, a vacuum's commands, a select's options, …);
 *   · sensor — one sensor, shown large: a reading, or a chart of its history;
 *   · list   — several entities as rows, switches with a small button, sensors optionally with a
 *     mini-chart of their history;
 *   · icons  — several entities as tiles, tinted by their state;
 *   · camera — one camera's snapshot, refreshed on a timer.
 *
 * States and service calls come from the shared helpers in homeassistant-shared.tsx;
 * the token stays on the server.
 */

import {
  ArrowDown,
  ArrowUp,
  Camera,
  ChevronDown,
  ChevronUp,
  House,
  Lock,
  LockOpen,
  Minus,
  Pause,
  Play,
  Plus,
  Power,
  SkipBack,
  SkipForward,
  Square,
  Thermometer,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Tooltip } from "@/components/tooltip";
import { readServiceResponse, useServiceData } from "@/lib/use-service-data";
import {
  boolAttr,
  callHaService,
  DomainIcon,
  HaCaption,
  type HaEntity,
  HaSlider,
  isOnState,
  isUnavailable,
  MiniSpark,
  numAttr,
  SensorIcon,
  strAttr,
  strListAttr,
  useHaEntities,
} from "@/widgets/homeassistant-shared";
import { Sparkline } from "@/widgets/sparkline";
import { WidgetFreshness } from "@/widgets/widget-caption";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

type Translator = ReturnType<typeof useTranslations>;

/** Domains whose press toggles: the small button in a row, the tile press, the big button. */
const TOGGLE_DOMAINS = [
  "switch",
  "light",
  "input_boolean",
  "fan",
  "valve",
  "siren",
  "humidifier",
  "automation",
];

/** Domains that only fire: a press runs them, there is no state to toggle back. */
const ACTIVATE_DOMAINS = ["scene", "script", "button"];

function isToggleDomain(domain: string): boolean {
  return TOGGLE_DOMAINS.includes(domain);
}

function isActivateDomain(domain: string): boolean {
  return ACTIVATE_DOMAINS.includes(domain);
}

/** The service that fires an activate domain. */
function activateService(domain: string): string {
  return domain === "button" ? "press" : "turn_on";
}

function formatTemp(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
}

/** The word for an HVAC mode, in the panel language (unknown modes keep Home Assistant's word). */
function hvacLabel(mode: string, t: Translator): string {
  switch (mode) {
    case "heat":
      return t("homeassistant.modeHeat");
    case "cool":
      return t("homeassistant.modeCool");
    case "auto":
      return t("homeassistant.modeAuto");
    case "dry":
      return t("homeassistant.modeDry");
    case "fan_only":
      return t("homeassistant.modeFanOnly");
    case "off":
      return t("homeassistant.modeOff");
    default:
      return mode;
  }
}

/** What an entity reads as, in one line: the temperature, the cover position, "playing", … */
function reading(entity: HaEntity, t: Translator, locale: string): string {
  if (isUnavailable(entity)) return t("homeassistant.unavailable");
  switch (entity.domain) {
    case "binary_sensor":
      return isOnState(entity.state) ? t("homeassistant.on") : t("homeassistant.off");
    case "cover": {
      if (boolAttr(entity, "opening")) return t("homeassistant.opening");
      if (boolAttr(entity, "closing")) return t("homeassistant.closing");
      const position = numAttr(entity, "current_position");
      if (position !== null) return `${Math.round(position)}%`;
      const closed = boolAttr(entity, "is_closed");
      if (closed !== null) return closed ? t("homeassistant.closed") : t("homeassistant.open");
      return entity.state === "closed" ? t("homeassistant.closed") : t("homeassistant.open");
    }
    case "climate":
    case "water_heater": {
      const current = numAttr(entity, "current_temperature");
      if (current !== null) return `${formatTemp(current, locale)}°`;
      return hvacLabel(entity.state, t);
    }
    case "media_player":
      switch (entity.state) {
        case "playing":
          return t("homeassistant.playing");
        case "paused":
          return t("homeassistant.paused");
        case "idle":
          return t("homeassistant.idle");
        case "off":
          return t("homeassistant.off");
        default:
          return entity.state;
      }
    case "lock":
      switch (entity.state) {
        case "locked":
          return t("homeassistant.locked");
        case "unlocked":
          return t("homeassistant.unlocked");
        case "locking":
          return t("homeassistant.locking");
        case "unlocking":
          return t("homeassistant.unlocking");
        case "jammed":
          return t("homeassistant.jammed");
        default:
          return entity.state;
      }
    case "valve": {
      const position = numAttr(entity, "current_position");
      if (position !== null) return `${Math.round(position)}%`;
      const closed = boolAttr(entity, "is_closed");
      if (closed !== null) return closed ? t("homeassistant.closed") : t("homeassistant.open");
      return entity.state === "closed" ? t("homeassistant.closed") : t("homeassistant.open");
    }
    case "vacuum": {
      const status = strAttr(entity, "status") ?? entity.state;
      switch (status) {
        case "cleaning":
          return t("homeassistant.cleaning");
        case "paused":
          return t("homeassistant.paused");
        case "returning":
          return t("homeassistant.returning");
        case "docked":
          return t("homeassistant.docked");
        case "idle":
          return t("homeassistant.idle");
        case "error":
          return t("homeassistant.vacuumError");
        default:
          return status;
      }
    }
    case "humidifier": {
      const current = numAttr(entity, "current_humidity");
      if (current !== null) return `${Math.round(current)}%`;
      return isOnState(entity.state) ? t("homeassistant.on") : t("homeassistant.off");
    }
    case "fan": {
      if (!isOnState(entity.state)) return t("homeassistant.off");
      const percentage = numAttr(entity, "percentage");
      return percentage !== null ? `${Math.round(percentage)}%` : t("homeassistant.on");
    }
    case "camera":
      return entity.state === "idle" ? t("homeassistant.idle") : entity.state;
    case "light": {
      if (!isOnState(entity.state)) return t("homeassistant.off");
      const brightness = numAttr(entity, "brightness");
      return brightness !== null ? `${Math.round(brightness / 2.55)}%` : t("homeassistant.on");
    }
    default:
      return entity.unit ? `${entity.state} ${entity.unit}` : entity.state;
  }
}

/** A quiet centered line (nothing chosen, unreachable): the legacy widget's empty states. */
function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center p-2 text-center text-base-content/60 text-sm">
      {children}
    </div>
  );
}

function useWidgetConfig(config: Record<string, unknown>) {
  const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";
  const title = typeof config.title === "string" ? config.title : "";
  const showTitle = config.showTitle !== false;
  const entity = typeof config.entity === "string" ? config.entity : "";
  const entities = useMemo(
    () =>
      Array.isArray(config.entities)
        ? config.entities.filter((item): item is string => typeof item === "string")
        : [],
    [config.entities],
  );
  const resources = config.resources === "charts" ? "charts" : "numbers";
  const groupByDomain = config.groupByDomain === true;
  return { connectionId, title, showTitle, entity, entities, resources, groupByDomain };
}

// ── One control entity, shown large ────────────────────────────────────────────────────────────

/** The "homeassistant-switch" widget: one control entity with its domain's own controls. */
export function HaSwitchWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const { connectionId, title, showTitle, entity: entityId } = useWidgetConfig(config);
  const { entities, error, loading, load } = useHaEntities(connectionId, entityId);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const entity = entities[0] ?? null;

  const call = useCallback(
    async (service: string, data?: Record<string, string | number | boolean>) => {
      if (!connectionId || !entityId || error || inFlight.current) return;
      inFlight.current = true;
      setPending(true);
      setActionError(null);
      try {
        await callHaService(connectionId, entityId, service, data);
        await load();
      } catch (reason) {
        setActionError(reason instanceof Error ? reason.message : String(reason));
      } finally {
        inFlight.current = false;
        setPending(false);
      }
    },
    [connectionId, entityId, error, load],
  );

  if (!connectionId || !entityId) return <Centered>{t("homeassistant.empty")}</Centered>;
  if (error && entities.length === 0) return <Centered>{t("homeassistant.unreachable")}</Centered>;
  if (!entity) {
    if (loading) {
      return (
        <div className="flex h-full flex-col gap-1">
          <HaCaption
            title={title || t("widgetType.homeassistant-switch")}
            showTitle={showTitle}
            onRefresh={load}
          />
          <div className="min-h-0 flex-1">
            <WidgetSkeleton rows={3} />
          </div>
        </div>
      );
    }
    return <Centered>{t("homeassistant.empty")}</Centered>;
  }

  const unavailable = isUnavailable(entity);
  const on = isOnState(entity.state);
  const disabled = unavailable || pending || Boolean(error);

  const bigButton = (icon: ReactNode, service: string, active: boolean, label: string) => (
    <Tooltip label={label}>
      <button
        type="button"
        aria-label={label}
        className={`btn btn-circle btn-lg ${active ? "btn-success" : "btn-ghost border-base-300"}`}
        disabled={disabled}
        onClick={() => void call(service)}
      >
        {icon}
      </button>
    </Tooltip>
  );

  const levelSlider = (
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    service: string,
    data: (value: number) => Record<string, string | number | boolean>,
  ) => (
    <div className="flex w-full max-w-56 items-center gap-2">
      <span className="shrink-0 text-base-content/60 text-xs">{label}</span>
      <HaSlider
        label={label}
        value={value}
        min={min}
        max={max}
        step={step}
        onCommit={(next) => void call(service, data(next))}
      />
    </div>
  );

  /** The domain's controls. Returns null for reading-only domains (the picker never offers them). */
  function controls(): ReactNode {
    if (isToggleDomain(entity.domain)) {
      const extras: ReactNode[] = [];
      if (entity.domain === "light") {
        const brightness = numAttr(entity, "brightness");
        if (brightness !== null) {
          extras.push(
            levelSlider(
              t("homeassistant.brightness"),
              Math.round(brightness / 2.55),
              0,
              100,
              1,
              "turn_on",
              (value) => ({
                brightness_pct: value,
              }),
            ),
          );
        }
      }
      if (entity.domain === "fan") {
        const presets = strListAttr(entity, "preset_modes");
        if (presets.length > 0) {
          extras.push(
            <select
              aria-label={entity.name}
              className="select select-sm w-full"
              value={strAttr(entity, "preset_mode") ?? ""}
              disabled={disabled}
              onChange={(event) =>
                void call("set_preset_mode", { preset_mode: event.target.value })
              }
            >
              {presets.map((preset) => (
                <option key={preset} value={preset}>
                  {preset}
                </option>
              ))}
            </select>,
          );
        }
        const percentage = numAttr(entity, "percentage");
        if (percentage !== null) {
          extras.push(
            levelSlider(
              t("homeassistant.value"),
              percentage,
              0,
              100,
              numAttr(entity, "percentage_step") ?? 1,
              "set_percentage",
              (value) => ({ percentage: value }),
            ),
          );
        }
      }
      if (entity.domain === "humidifier") {
        const target = numAttr(entity, "humidity");
        if (target !== null) {
          extras.push(
            levelSlider(
              t("homeassistant.humidity"),
              target,
              0,
              100,
              1,
              "set_humidity",
              (value) => ({
                humidity: value,
              }),
            ),
          );
        }
      }
      return (
        <>
          {bigButton(<DomainIcon entity={entity} className="size-8" />, "toggle", on, entity.name)}
          {extras.map((extra, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed set of sliders, never reordered
            <div key={index} className="w-full max-w-56">
              {extra}
            </div>
          ))}
        </>
      );
    }

    switch (entity.domain) {
      case "cover": {
        const position = numAttr(entity, "current_position");
        const roundButton = (icon: ReactNode, service: string, label: string) => (
          <Tooltip label={label}>
            <button
              type="button"
              aria-label={label}
              className="btn btn-circle btn-ghost border-base-300"
              disabled={disabled}
              onClick={() => void call(service)}
            >
              {icon}
            </button>
          </Tooltip>
        );
        return (
          <>
            <div className="flex items-center gap-3">
              {roundButton(<ArrowUp className="size-5" />, "open_cover", t("homeassistant.open"))}
              {roundButton(<Square className="size-5" />, "stop_cover", t("homeassistant.stop"))}
              {roundButton(
                <ArrowDown className="size-5" />,
                "close_cover",
                t("homeassistant.closed"),
              )}
            </div>
            {position !== null &&
              levelSlider(
                t("homeassistant.position"),
                position,
                0,
                100,
                1,
                "set_cover_position",
                (value) => ({
                  position: value,
                }),
              )}
          </>
        );
      }
      case "climate":
      case "water_heater": {
        const current = numAttr(entity, "current_temperature");
        const target = numAttr(entity, "temperature");
        const step = numAttr(entity, "target_temperature_step") ?? 0.5;
        const min = numAttr(entity, "min_temp") ?? (target !== null ? target - 10 : 0);
        const max = numAttr(entity, "max_temp") ?? (target !== null ? target + 10 : 40);
        const modes = strListAttr(
          entity,
          entity.domain === "climate" ? "hvac_modes" : "operation_list",
        );
        const modeKey = entity.domain === "climate" ? "hvac_mode" : "operation_mode";
        const fanModes = entity.domain === "climate" ? strListAttr(entity, "fan_modes") : [];
        const setTarget = (value: number) => {
          const clamped = Math.min(max, Math.max(min, Math.round(value * 100) / 100));
          void call("set_temperature", { temperature: clamped });
        };
        return (
          <>
            <span className="flex items-center gap-2">
              <Thermometer className="size-8 shrink-0 text-base-content/45" />
              <span className="font-semibold text-4xl tabular-nums">
                {current !== null ? `${formatTemp(current, locale)}°` : "—"}
              </span>
            </span>
            {target !== null && (
              <span className="flex items-center gap-3">
                <button
                  type="button"
                  aria-label={t("homeassistant.temperature")}
                  className="btn btn-circle btn-ghost btn-sm border-base-300"
                  disabled={disabled}
                  onClick={() => setTarget(target - step)}
                >
                  <Minus className="size-4" />
                </button>
                <span className="flex flex-col items-center">
                  <span className="text-[10px] text-base-content/60 uppercase tracking-wide">
                    {t("homeassistant.target")}
                  </span>
                  <span className="font-medium text-xl tabular-nums">
                    {formatTemp(target, locale)}°
                  </span>
                </span>
                <button
                  type="button"
                  aria-label={t("homeassistant.temperature")}
                  className="btn btn-circle btn-ghost btn-sm border-base-300"
                  disabled={disabled}
                  onClick={() => setTarget(target + step)}
                >
                  <Plus className="size-4" />
                </button>
              </span>
            )}
            {modes.length > 1 && (
              <select
                aria-label={t("homeassistant.mode")}
                className="select select-sm w-auto max-w-44"
                value={strAttr(entity, modeKey) ?? ""}
                disabled={disabled}
                onChange={(event) =>
                  void call(entity.domain === "climate" ? "set_hvac_mode" : "set_operation_mode", {
                    [modeKey]: event.target.value,
                  })
                }
              >
                {modes.map((mode) => (
                  <option key={mode} value={mode}>
                    {entity.domain === "climate" ? hvacLabel(mode, t) : mode}
                  </option>
                ))}
              </select>
            )}
            {fanModes.length > 1 && (
              <select
                aria-label={t("homeassistant.fanOnly")}
                className="select select-sm w-auto max-w-44"
                value={strAttr(entity, "fan_mode") ?? ""}
                disabled={disabled}
                onChange={(event) => void call("set_fan_mode", { fan_mode: event.target.value })}
              >
                {fanModes.map((mode) => (
                  <option key={mode} value={mode}>
                    {mode}
                  </option>
                ))}
              </select>
            )}
          </>
        );
      }
      case "media_player": {
        if (entity.state === "off") {
          return bigButton(<Power className="size-8" />, "turn_on", false, t("homeassistant.play"));
        }
        const volume = numAttr(entity, "volume_level");
        const muted = boolAttr(entity, "is_volume_muted") ?? false;
        const roundButton = (
          icon: ReactNode,
          service: string,
          label: string,
          data?: Record<string, string | number | boolean>,
        ) => (
          <Tooltip label={label}>
            <button
              type="button"
              aria-label={label}
              className="btn btn-circle btn-ghost border-base-300"
              disabled={disabled}
              onClick={() => void call(service, data)}
            >
              {icon}
            </button>
          </Tooltip>
        );
        return (
          <>
            <div className="flex items-center gap-3">
              {roundButton(
                <SkipBack className="size-5" />,
                "media_previous_track",
                t("homeassistant.previousTrack"),
              )}
              <Tooltip
                label={
                  entity.state === "playing" ? t("homeassistant.pause") : t("homeassistant.play")
                }
              >
                <button
                  type="button"
                  aria-label={
                    entity.state === "playing" ? t("homeassistant.pause") : t("homeassistant.play")
                  }
                  className="btn btn-circle btn-primary btn-lg"
                  disabled={disabled}
                  onClick={() =>
                    void call(entity.state === "playing" ? "media_pause" : "media_play")
                  }
                >
                  {entity.state === "playing" ? (
                    <Pause className="size-8" />
                  ) : (
                    <Play className="size-8" />
                  )}
                </button>
              </Tooltip>
              {roundButton(
                <SkipForward className="size-5" />,
                "media_next_track",
                t("homeassistant.nextTrack"),
              )}
            </div>
            {volume !== null && (
              <div className="flex w-full max-w-56 items-center gap-2">
                <Tooltip label={muted ? t("homeassistant.unmute") : t("homeassistant.mute")}>
                  <button
                    type="button"
                    aria-label={muted ? t("homeassistant.unmute") : t("homeassistant.mute")}
                    className="btn btn-ghost btn-xs shrink-0"
                    disabled={disabled}
                    onClick={() => void call("volume_mute", { is_volume_muted: !muted })}
                  >
                    {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
                  </button>
                </Tooltip>
                <HaSlider
                  label={t("homeassistant.volume")}
                  value={Math.round(volume * 100)}
                  min={0}
                  max={100}
                  onCommit={(value) => void call("volume_set", { volume_level: value / 100 })}
                />
              </div>
            )}
          </>
        );
      }
      case "lock": {
        const locked = entity.state === "locked";
        return bigButton(
          locked ? <Lock className="size-8" /> : <LockOpen className="size-8" />,
          locked ? "unlock" : "lock",
          locked,
          locked ? t("homeassistant.unlocked") : t("homeassistant.locked"),
        );
      }
      case "vacuum": {
        const roundButton = (icon: ReactNode, service: string, label: string) => (
          <Tooltip label={label}>
            <button
              type="button"
              aria-label={label}
              className="btn btn-circle btn-ghost border-base-300"
              disabled={disabled}
              onClick={() => void call(service)}
            >
              {icon}
            </button>
          </Tooltip>
        );
        return (
          <div className="flex items-center gap-3">
            {roundButton(<Play className="size-5" />, "start", t("homeassistant.start"))}
            {roundButton(<Pause className="size-5" />, "pause", t("homeassistant.paused"))}
            {roundButton(<Square className="size-5" />, "stop", t("homeassistant.stop"))}
            {roundButton(
              <House className="size-5" />,
              "return_to_base",
              t("homeassistant.returnToBase"),
            )}
          </div>
        );
      }
      case "input_select":
      case "select": {
        const options = strListAttr(entity, "options");
        return (
          <select
            aria-label={entity.name}
            className="select w-full max-w-56"
            value={strAttr(entity, "current_option") ?? entity.state}
            disabled={disabled}
            onChange={(event) => void call("select_option", { option: event.target.value })}
          >
            {options.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        );
      }
      case "number":
      case "input_number": {
        const value = Number(entity.state);
        return (
          <>
            <span className="font-semibold text-3xl tabular-nums">
              {Number.isFinite(value) ? formatTemp(value, locale) : entity.state}
              {entity.unit ? (
                <span className="text-base text-base-content/50"> {entity.unit}</span>
              ) : null}
            </span>
            {levelSlider(
              t("homeassistant.value"),
              Number.isFinite(value) ? value : 0,
              numAttr(entity, "min") ?? 0,
              numAttr(entity, "max") ?? 100,
              numAttr(entity, "step") ?? 1,
              "set_value",
              (next) => ({ value: next }),
            )}
          </>
        );
      }
      default:
        if (isActivateDomain(entity.domain)) {
          return bigButton(
            <Zap className="size-8" />,
            activateService(entity.domain),
            false,
            t("homeassistant.activate"),
          );
        }
        return null;
    }
  }

  // The controls already show the value these domains read out — a second line would repeat it.
  const valueShown = ["climate", "water_heater", "number", "input_number"].includes(entity.domain);
  const mediaTitle = entity.domain === "media_player" ? strAttr(entity, "media_title") : null;
  const mediaArtist = entity.domain === "media_player" ? strAttr(entity, "media_artist") : null;

  return (
    <div className="flex h-full flex-col gap-1 p-2">
      <HaCaption
        title={title || t("widgetType.homeassistant-switch")}
        showTitle={showTitle}
        onRefresh={load}
      />
      <WidgetFreshness stale={Boolean(error)} />
      {actionError && (
        <p role="alert" className="px-1 text-error text-xs">
          {actionError}
        </p>
      )}
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-auto">
        <Tooltip label={entity.entityId}>
          <span className="max-w-full truncate text-base-content/60 text-sm">{entity.name}</span>
        </Tooltip>
        {controls()}
        {mediaTitle && (
          <span className="max-w-full truncate text-center text-sm">
            {mediaTitle}
            {mediaArtist ? <span className="text-base-content/50"> · {mediaArtist}</span> : null}
          </span>
        )}
        {!valueShown && controls() !== null && (
          <span className="font-medium text-sm">{reading(entity, t, locale)}</span>
        )}
      </div>
    </div>
  );
}

// ── One sensor, shown large ────────────────────────────────────────────────────────────────────

/** The "homeassistant-sensor" widget: one sensor as a big reading, or a chart of its history. */
export function HaSensorWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const { connectionId, title, showTitle, entity: entityId, resources } = useWidgetConfig(config);
  const { entities, error, loading, load } = useHaEntities(connectionId, entityId);
  const entity = entities[0] ?? null;
  const historyUrl =
    resources === "charts" && connectionId && entityId
      ? `/api/homeassistant/history?connectionId=${encodeURIComponent(connectionId)}&entityId=${encodeURIComponent(entityId)}`
      : null;
  const trend = useServiceData<{ points?: Array<{ value: number }> }>(historyUrl, 5 * 60_000);
  const history = (trend.data?.points ?? []).map((point) => point.value);

  if (!connectionId || !entityId) return <Centered>{t("homeassistant.empty")}</Centered>;
  if (error && entities.length === 0) return <Centered>{t("homeassistant.unreachable")}</Centered>;
  if (!entity) {
    if (loading) {
      return (
        <div className="flex h-full flex-col gap-1">
          <HaCaption
            title={title || t("widgetType.homeassistant-sensor")}
            showTitle={showTitle}
            onRefresh={load}
          />
          <div className="min-h-0 flex-1">
            <WidgetSkeleton rows={3} />
          </div>
        </div>
      );
    }
    return <Centered>{t("homeassistant.empty")}</Centered>;
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-1 p-2">
      <HaCaption
        title={title || t("widgetType.homeassistant-sensor")}
        showTitle={showTitle}
        onRefresh={async () => {
          await Promise.all([load(), trend.load()]);
        }}
      />
      <WidgetFreshness stale={Boolean(error || trend.error)} />
      <Tooltip label={entity.entityId}>
        <span className="max-w-full shrink-0 truncate text-center text-base-content/60 text-sm">
          {entity.name}
        </span>
      </Tooltip>
      {resources === "charts" ? (
        <div className="min-h-0 w-full flex-1">
          <Sparkline
            points={history}
            label=""
            value={reading(entity, t, locale)}
            overlay
            svgClassName="block h-full w-full"
          />
        </div>
      ) : (
        <span className="flex flex-1 items-center justify-center gap-2">
          <SensorIcon
            deviceClass={entity.deviceClass}
            className={`size-8 shrink-0 ${entity.domain === "binary_sensor" && isOnState(entity.state) ? "text-success" : "text-base-content/45"}`}
          />
          <span className="font-semibold text-3xl tabular-nums">{reading(entity, t, locale)}</span>
        </span>
      )}
    </div>
  );
}

/** The domain kinds the list and tiles can group by, in display order (labels are message keys). */
const DOMAIN_GROUPS: Array<{ key: string; labelKey: string; domains: string[] }> = [
  {
    key: "power",
    labelKey: "homeassistant.groupPower",
    domains: ["switch", "light", "input_boolean", "fan", "siren"],
  },
  {
    key: "climate",
    labelKey: "homeassistant.groupClimate",
    domains: ["climate", "water_heater", "humidifier"],
  },
  { key: "covers", labelKey: "homeassistant.groupCovers", domains: ["cover", "valve"] },
  { key: "media", labelKey: "homeassistant.groupMedia", domains: ["media_player"] },
  { key: "locks", labelKey: "homeassistant.groupLocks", domains: ["lock"] },
  {
    key: "scenes",
    labelKey: "homeassistant.groupScenes",
    domains: ["scene", "script", "button", "automation"],
  },
  {
    key: "sensors",
    labelKey: "homeassistant.groupSensors",
    domains: ["sensor", "binary_sensor", "device_tracker"],
  },
  {
    key: "controls",
    labelKey: "homeassistant.groupControls",
    domains: ["input_select", "select", "number", "input_number"],
  },
  { key: "vacuums", labelKey: "homeassistant.groupVacuum", domains: ["vacuum"] },
  { key: "cameras", labelKey: "homeassistant.groupCameras", domains: ["camera"] },
];

interface EntitySection {
  key: string;
  label: string;
  entities: HaEntity[];
}

/** Splits entities into their domain-kind sections, in group order (unknown domains last, by name). */
function groupSections(entities: HaEntity[], t: Translator): EntitySection[] {
  const byKey = new Map<string, EntitySection>();
  for (const entity of entities) {
    const group = DOMAIN_GROUPS.find((candidate) => candidate.domains.includes(entity.domain));
    const key = group?.key ?? entity.domain;
    let section = byKey.get(key);
    if (!section) {
      section = { key, label: group ? t(group.labelKey) : entity.domain, entities: [] };
      byKey.set(key, section);
    }
    section.entities.push(entity);
  }
  const order = (key: string) => {
    const index = DOMAIN_GROUPS.findIndex((group) => group.key === key);
    return index === -1 ? DOMAIN_GROUPS.length : index;
  };
  return [...byKey.values()].sort((a, b) => order(a.key) - order(b.key));
}

/** The batched histories of the numeric sensors among `entities`, refreshed every five minutes. */
type HaSeries = Record<string, Array<{ value: number }>>;

async function readHaSeries(url: string, signal: AbortSignal): Promise<HaSeries> {
  const params = new URLSearchParams(url.split("?")[1]);
  const ids = (params.get("ids") ?? "").split(",");
  const series: HaSeries = {};
  for (let offset = 0; offset < ids.length; offset += 16) {
    params.set("ids", ids.slice(offset, offset + 16).join(","));
    const data = (await readServiceResponse(`/api/homeassistant/history?${params}`, signal)) as {
      series?: HaSeries;
    };
    Object.assign(series, data.series);
  }
  return series;
}

function useHaSeries(connectionId: string, entities: HaEntity[], enabled: boolean) {
  const ids = entities
    .filter((entity) => entity.domain === "sensor")
    .map((entity) => entity.entityId)
    .sort();
  const url =
    enabled && connectionId && ids.length
      ? `/api/homeassistant/history?connectionId=${encodeURIComponent(connectionId)}&ids=${encodeURIComponent(ids.join(","))}`
      : null;
  const { data } = useServiceData(url, 5 * 60_000, false, undefined, readHaSeries);
  return Object.fromEntries(
    Object.entries(data ?? {}).map(([id, points]) => [id, points.map((point) => point.value)]),
  );
}

// ── Several entities as rows ───────────────────────────────────────────────────────────────────

/** The "homeassistant-list" widget: rows with a small control, sensors optionally with a mini-chart. */
export function HaListWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const {
    connectionId,
    title,
    showTitle,
    entities: configEntities,
    resources,
    groupByDomain,
  } = useWidgetConfig(config);
  const ids = configEntities.join(",");
  const { entities, error, loading, load } = useHaEntities(connectionId, ids);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const pendingRef = useRef(new Set<string>());
  const [actionError, setActionError] = useState<string | null>(null);
  const series = useHaSeries(connectionId, entities, resources === "charts");

  const call = useCallback(
    async (entity: HaEntity, service: string, data?: Record<string, string | number | boolean>) => {
      if (error || pendingRef.current.has(entity.entityId)) return;
      pendingRef.current.add(entity.entityId);
      setPending(new Set(pendingRef.current));
      setActionError(null);
      try {
        await callHaService(connectionId, entity.entityId, service, data);
        await load();
      } catch (reason) {
        setActionError(reason instanceof Error ? reason.message : String(reason));
      } finally {
        pendingRef.current.delete(entity.entityId);
        setPending(new Set(pendingRef.current));
      }
    },
    [connectionId, error, load],
  );

  if (!connectionId || configEntities.length === 0)
    return <Centered>{t("homeassistant.empty")}</Centered>;
  if (error && entities.length === 0) return <Centered>{t("homeassistant.unreachable")}</Centered>;
  if (loading && entities.length === 0) {
    return (
      <div className="flex h-full flex-col gap-1">
        <HaCaption
          title={title || t("widgetType.homeassistant-list")}
          showTitle={showTitle}
          onRefresh={load}
        />
        <div className="min-h-0 flex-1">
          <WidgetSkeleton rows={4} />
        </div>
      </div>
    );
  }

  const rowControl = (entity: HaEntity): ReactNode => {
    const unavailable = isUnavailable(entity);
    const busy = unavailable || Boolean(error) || pending.has(entity.entityId);
    const on = isOnState(entity.state);

    if (isToggleDomain(entity.domain)) {
      const level =
        entity.domain === "light"
          ? numAttr(entity, "brightness")
          : entity.domain === "fan"
            ? numAttr(entity, "percentage")
            : null;
      const levelText =
        level !== null ? `${Math.round(entity.domain === "light" ? level / 2.55 : level)}%` : null;
      return (
        <>
          {on && levelText && (
            <span className="shrink-0 text-base-content/50 text-xs tabular-nums">{levelText}</span>
          )}
          <button
            type="button"
            className={`btn btn-xs shrink-0 ${on ? "btn-success" : "btn-ghost border-base-300"}`}
            disabled={busy}
            onClick={() => void call(entity, "toggle")}
          >
            {unavailable
              ? t("homeassistant.unavailable")
              : on
                ? t("homeassistant.on")
                : t("homeassistant.off")}
          </button>
        </>
      );
    }
    if (entity.domain === "cover") {
      const iconButton = (service: string, label: string, icon: ReactNode) => (
        <button
          type="button"
          aria-label={label}
          className="btn btn-ghost btn-xs shrink-0 px-1"
          disabled={busy}
          onClick={() => void call(entity, service)}
        >
          {icon}
        </button>
      );
      return (
        <>
          <span className="shrink-0 text-base-content/60 text-xs tabular-nums">
            {reading(entity, t, locale)}
          </span>
          {iconButton("open_cover", t("homeassistant.open"), <ChevronUp className="size-3.5" />)}
          {iconButton(
            "close_cover",
            t("homeassistant.closed"),
            <ChevronDown className="size-3.5" />,
          )}
        </>
      );
    }
    if (entity.domain === "media_player") {
      return (
        <>
          <span className="shrink-0 text-base-content/60 text-xs">
            {reading(entity, t, locale)}
          </span>
          <button
            type="button"
            aria-label={
              entity.state === "playing" ? t("homeassistant.pause") : t("homeassistant.play")
            }
            className="btn btn-ghost btn-xs shrink-0 px-1"
            disabled={busy}
            onClick={() =>
              void call(entity, entity.state === "playing" ? "media_pause" : "media_play")
            }
          >
            {entity.state === "playing" ? (
              <Pause className="size-3.5" />
            ) : (
              <Play className="size-3.5" />
            )}
          </button>
        </>
      );
    }
    if (entity.domain === "lock") {
      return (
        <>
          <span className="shrink-0 text-base-content/60 text-xs">
            {reading(entity, t, locale)}
          </span>
          <button
            type="button"
            aria-label={
              entity.state === "locked" ? t("homeassistant.unlocked") : t("homeassistant.locked")
            }
            className="btn btn-ghost btn-xs shrink-0 px-1"
            disabled={busy}
            onClick={() => void call(entity, entity.state === "locked" ? "unlock" : "lock")}
          >
            {entity.state === "locked" ? (
              <Lock className="size-3.5" />
            ) : (
              <LockOpen className="size-3.5" />
            )}
          </button>
        </>
      );
    }
    if (isActivateDomain(entity.domain)) {
      return (
        <button
          type="button"
          aria-label={t("homeassistant.activate")}
          className="btn btn-ghost btn-xs shrink-0 px-1"
          disabled={busy}
          onClick={() => void call(entity, activateService(entity.domain))}
        >
          <Zap className="size-3.5" />
        </button>
      );
    }
    return (
      <span
        className={`shrink-0 text-sm tabular-nums ${unavailable ? "text-base-content/50" : "font-medium"}`}
      >
        {reading(entity, t, locale)}
      </span>
    );
  };

  const rowFor = (entity: HaEntity) => {
    const unavailable = isUnavailable(entity);
    const on = isOnState(entity.state);
    const points = series[entity.entityId] ?? [];
    return (
      <li key={entity.entityId} className="flex items-center gap-2 rounded-field px-1 py-1">
        {isToggleDomain(entity.domain) ? (
          <span
            className={`inline-block size-2.5 shrink-0 rounded-full ${
              unavailable ? "bg-error" : on ? "bg-success" : "bg-base-content/30"
            }`}
            aria-hidden
          />
        ) : (
          <DomainIcon entity={entity} className="size-4 shrink-0 text-base-content/45" />
        )}
        <Tooltip label={entity.entityId} className="min-w-0 flex-1">
          <span className="block truncate text-sm">{entity.name}</span>
        </Tooltip>
        {resources === "charts" && <MiniSpark points={points} />}
        {rowControl(entity)}
      </li>
    );
  };

  return (
    <div className="flex h-full flex-col gap-1">
      <HaCaption
        title={title || t("widgetType.homeassistant-list")}
        showTitle={showTitle}
        onRefresh={load}
      />
      <WidgetFreshness stale={Boolean(error)} />
      {actionError && (
        <p role="alert" className="px-1 text-error text-xs">
          {actionError}
        </p>
      )}
      <div className="hh-links flex min-h-0 flex-1 flex-col gap-2 overflow-auto">
        {groupByDomain ? (
          groupSections(entities, t).map((section) => (
            <div key={section.key} className="flex flex-col">
              <p className="px-1 pt-1 font-medium text-[10px] text-base-content/45 uppercase tracking-wide">
                {section.label}
              </p>
              <ul className="flex flex-col gap-0.5">{section.entities.map(rowFor)}</ul>
            </div>
          ))
        ) : (
          <ul className="flex flex-col gap-0.5">{entities.map(rowFor)}</ul>
        )}
      </div>
    </div>
  );
}

// ── Several entities as tiles ──────────────────────────────────────────────────────────────────

/** The tile tint of an entity: a soft wash when it is on or moving, nothing when it rests. */
function tileTint(entity: HaEntity, t: Translator): { tile: string; icon: string } {
  if (isUnavailable(entity)) return { tile: "opacity-60", icon: "text-base-content/45" };
  const moving =
    (entity.domain === "cover" && (boolAttr(entity, "opening") || boolAttr(entity, "closing"))) ||
    entity.state === "locking" ||
    entity.state === "unlocking" ||
    (entity.domain === "vacuum" &&
      (strAttr(entity, "status") === "cleaning" || strAttr(entity, "status") === "returning"));
  if (moving) return { tile: "bg-primary/10", icon: "text-primary" };
  if (entity.domain === "climate" || entity.domain === "water_heater") {
    const action = strAttr(entity, "hvac_action");
    if (action === "heating" || action === "cooling" || action === "drying") {
      return { tile: "bg-warning/10", icon: "text-warning" };
    }
    return { tile: "", icon: "text-base-content/60" };
  }
  void t;
  if (isToggleDomain(entity.domain) && isOnState(entity.state)) {
    return { tile: "bg-success/10", icon: "text-success" };
  }
  if (entity.domain === "media_player" && entity.state === "playing") {
    return { tile: "bg-primary/10", icon: "text-primary" };
  }
  return { tile: "", icon: "text-base-content/60" };
}

/** The "homeassistant-icons" widget: tiles tinted by state, tappable where the entity takes a press. */
export function HaIconsWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const {
    connectionId,
    title,
    showTitle,
    entities: configEntities,
    resources,
    groupByDomain,
  } = useWidgetConfig(config);
  const ids = configEntities.join(",");
  const { entities, error, loading, load } = useHaEntities(connectionId, ids);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const pendingRef = useRef(new Set<string>());
  const [actionError, setActionError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [failedCameras, setFailedCameras] = useState<Record<string, number>>({});
  const series = useHaSeries(connectionId, entities, resources === "charts");

  // Camera snapshots refresh on the same half-minute cadence as the camera widget.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) setTick((value) => value + 1);
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const call = useCallback(
    async (entity: HaEntity, service: string) => {
      if (error || pendingRef.current.has(entity.entityId)) return;
      pendingRef.current.add(entity.entityId);
      setPending(new Set(pendingRef.current));
      setActionError(null);
      try {
        await callHaService(connectionId, entity.entityId, service);
        await load();
      } catch (reason) {
        setActionError(reason instanceof Error ? reason.message : String(reason));
      } finally {
        pendingRef.current.delete(entity.entityId);
        setPending(new Set(pendingRef.current));
      }
    },
    [connectionId, error, load],
  );

  if (!connectionId || configEntities.length === 0)
    return <Centered>{t("homeassistant.empty")}</Centered>;
  if (error && entities.length === 0) return <Centered>{t("homeassistant.unreachable")}</Centered>;
  if (loading && entities.length === 0) {
    return (
      <div className="flex h-full flex-col gap-1">
        <HaCaption
          title={title || t("widgetType.homeassistant-icons")}
          showTitle={showTitle}
          onRefresh={load}
        />
        <div className="min-h-0 flex-1">
          <WidgetSkeleton rows={4} />
        </div>
      </div>
    );
  }

  /** What a press on the tile does, per domain — or null when the tile is only a reading. */
  const pressService = (entity: HaEntity): string | null => {
    if (isToggleDomain(entity.domain)) return "toggle";
    if (isActivateDomain(entity.domain)) return activateService(entity.domain);
    switch (entity.domain) {
      case "cover":
        return boolAttr(entity, "is_closed") === false || entity.state === "open"
          ? "close_cover"
          : "open_cover";
      case "lock":
        return entity.state === "locked" ? "unlock" : "lock";
      case "media_player":
        return entity.state === "playing" ? "media_pause" : "media_play";
      default:
        return null;
    }
  };

  const tileFor = (entity: HaEntity) => {
    const tint = tileTint(entity, t);
    const unavailable = isUnavailable(entity);
    const service = pressService(entity);
    const points = series[entity.entityId] ?? [];
    const isCamera = entity.domain === "camera" && failedCameras[entity.entityId] !== tick;
    const tileClass = `widget-no-drag flex flex-col items-center justify-center gap-1 rounded-field p-1.5 text-center ${tint.tile} ${service && !tint.tile ? "hover:bg-base-200" : ""} ${service ? "cursor-pointer" : ""}`;
    const inner = (
      <>
        <Tooltip label={entity.entityId} className="w-full">
          <span className="block truncate text-xs">{entity.name}</span>
        </Tooltip>
        {isCamera ? (
          // biome-ignore lint/performance/noImgElement: our own route serves the snapshot
          <img
            src={`/api/homeassistant/camera?connectionId=${encodeURIComponent(connectionId)}&entityId=${encodeURIComponent(entity.entityId)}&t=${tick}`}
            alt={entity.name}
            className="h-12 w-full rounded-field object-cover"
            onError={() => setFailedCameras((prev) => ({ ...prev, [entity.entityId]: tick }))}
          />
        ) : (
          <DomainIcon entity={entity} className={`size-7 shrink-0 ${tint.icon}`} />
        )}
        <span className="w-full truncate font-medium text-xs">{reading(entity, t, locale)}</span>
        {resources === "charts" && entity.domain === "sensor" && (
          <MiniSpark points={points} className="h-5 w-full text-primary" />
        )}
      </>
    );
    return service ? (
      <button
        key={entity.entityId}
        type="button"
        className={tileClass}
        disabled={unavailable || Boolean(error) || pending.has(entity.entityId)}
        onClick={() => void call(entity, service)}
      >
        {inner}
      </button>
    ) : (
      <div key={entity.entityId} className={tileClass}>
        {inner}
      </div>
    );
  };

  const gridFor = (list: HaEntity[]) => (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] content-start gap-1">
      {list.map(tileFor)}
    </div>
  );

  return (
    <div className="flex h-full flex-col gap-1">
      <HaCaption
        title={title || t("widgetType.homeassistant-icons")}
        showTitle={showTitle}
        onRefresh={() => {
          setTick((value) => value + 1);
          return load();
        }}
      />
      <WidgetFreshness stale={Boolean(error)} />
      {actionError && (
        <p role="alert" className="px-1 text-error text-xs">
          {actionError}
        </p>
      )}
      <div className="hh-links flex min-h-0 flex-1 flex-col gap-2 overflow-auto p-1">
        {groupByDomain
          ? groupSections(entities, t).map((section) => (
              <div key={section.key} className="flex flex-col gap-1">
                <p className="px-1 font-medium text-[10px] text-base-content/45 uppercase tracking-wide">
                  {section.label}
                </p>
                {gridFor(section.entities)}
              </div>
            ))
          : gridFor(entities)}
      </div>
    </div>
  );
}

// ── One camera ─────────────────────────────────────────────────────────────────────────────────

/** The "homeassistant-camera" widget: a camera's snapshot, refreshed every thirty seconds. */
export function HaCameraWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const { connectionId, title, showTitle, entity: entityId } = useWidgetConfig(config);
  const [tick, setTick] = useState(0);
  const [failedSource, setFailedSource] = useState<string | null>(null);

  useEffect(() => {
    if (!connectionId || !entityId) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setTick((value) => value + 1);
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [connectionId, entityId]);

  if (!connectionId || !entityId) return <Centered>{t("homeassistant.empty")}</Centered>;

  const src = `/api/homeassistant/camera?connectionId=${encodeURIComponent(connectionId)}&entityId=${encodeURIComponent(entityId)}&t=${tick}`;

  return (
    <div className="flex h-full min-h-0 flex-col gap-1 p-1">
      <HaCaption
        title={title || t("widgetType.homeassistant-camera")}
        showTitle={showTitle}
        onRefresh={() => setTick((value) => value + 1)}
      />
      {failedSource === src ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 rounded-box bg-base-200/60 p-3 text-center">
          <Camera className="size-8 text-base-content/40" />
          <span className="text-base-content/60 text-sm">{t("homeassistant.cameraError")}</span>
        </div>
      ) : (
        // biome-ignore lint/performance/noImgElement: our own route serves the snapshot
        <img
          src={src}
          alt={entityId}
          className="min-h-0 w-full flex-1 rounded-box border border-base-300 object-cover"
          onError={() => setFailedSource(src)}
        />
      )}
    </div>
  );
}
