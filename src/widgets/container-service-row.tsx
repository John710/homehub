"use client";

import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useRef, useState } from "react";
import type { AdguardStats } from "@/lib/adguard";
import {
  CONTAINER_SERVICE_FIELDS,
  CONTAINER_SERVICE_LIMIT,
  type ContainerMetricProvider,
  type ContainerService,
} from "@/lib/container-service";
import type { CrowdsecDecision } from "@/lib/crowdsec";
import type { DatabasusBackup, DatabasusDatabase } from "@/lib/databasus";
import { formatBytes } from "@/lib/format";
import type { ImmichStatistics } from "@/lib/immich";
import type { TrackerResult } from "@/lib/speedtest-tracker";
import type { TraefikState } from "@/lib/traefik";
import { useServiceData } from "@/lib/use-service-data";
import type { ZerobyteBackup, ZerobyteRepository } from "@/lib/zerobyte";
import {
  callHaService,
  DomainIcon,
  haPressService,
  isOnState,
  isUnavailable,
  useHaEntities,
} from "@/widgets/homeassistant-shared";

type Cell = {
  key: string;
  label: string;
  value: string;
  icon?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
};

function SummaryRow({ cells, error }: { cells: Cell[]; error: string | null }) {
  const t = useTranslations();
  if (cells.length === 0) return null;
  return (
    <dl
      aria-label={t("container.serviceSummary")}
      data-container-summary=""
      className="grid min-w-0 shrink-0 gap-1"
      style={{ gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))` }}
    >
      {cells.map(({ key, label, value, icon, onPress, disabled }) => (
        <div
          key={key}
          className="relative min-w-0 rounded-field bg-base-200/65 px-1.5 py-1 text-center"
          title={`${label}: ${value}${error ? ` · ${t("common.staleData")}` : ""}`}
        >
          <dt className="truncate text-base-content/70 text-[10px]">{label}</dt>
          <dd className="flex items-center justify-center gap-1 font-semibold text-xs tabular-nums">
            {icon}
            <span className="min-w-0 truncate">{value}</span>
            {onPress && (
              <button
                type="button"
                className="widget-no-drag absolute inset-0 rounded-field enabled:cursor-pointer enabled:hover:bg-base-content/10 focus-visible:outline focus-visible:outline-primary"
                aria-label={`${label}: ${value}`}
                disabled={disabled}
                onClick={onPress}
              />
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function HomeAssistantSummary({
  connectionId,
  entityIds,
  entityLabels,
}: Extract<ContainerService, { provider: "homeassistant" }>) {
  const t = useTranslations("homeassistant");
  const ids = entityIds.slice(0, CONTAINER_SERVICE_LIMIT);
  const { entities, error, load } = useHaEntities(connectionId, ids.join(","), entityLabels);
  const tCommon = useTranslations("common");
  const inFlight = useRef(new Set<string>());
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [actionError, setActionError] = useState<string | null>(null);

  async function press(id: string, service: string) {
    if (inFlight.current.has(id)) return;
    inFlight.current.add(id);
    setPending(new Set(inFlight.current));
    setActionError(null);
    try {
      await callHaService(connectionId, id, service);
      await load();
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : tCommon("genericError"));
    } finally {
      inFlight.current.delete(id);
      setPending(new Set(inFlight.current));
    }
  }
  const byId = new Map(entities.map((entity) => [entity.entityId, entity]));
  const cells = ids.map((key) => {
    const entity = byId.get(key);
    if (!entity) return { key, label: entityLabels?.[key]?.trim() || key, value: "—" };
    const service = haPressService(entity);
    const state = entity.state;
    const value = isUnavailable(entity)
      ? t("unavailable")
      : state === "on" || state === "off"
        ? t(state)
        : [state, entity.unit].filter(Boolean).join(" ");
    return {
      key,
      label: entity.name,
      onPress: service ? () => void press(key, service) : undefined,
      disabled: Boolean(error) || isUnavailable(entity) || pending.has(key),
      value,
      icon: (
        <DomainIcon
          entity={entity}
          className={`size-3 shrink-0 ${isOnState(state) ? "text-success" : "text-base-content/50"}`}
        />
      ),
    };
  });
  return (
    <>
      <SummaryRow cells={cells} error={error} />
      {actionError && (
        <p role="alert" className="text-error text-xs">
          {actionError}
        </p>
      )}
    </>
  );
}

interface MetricData {
  statistics?: ImmichStatistics;
  stats?: AdguardStats;
  routers?: TraefikState["routers"];
  services?: TraefikState["services"];
  decisions?: CrowdsecDecision[];
  databases?: DatabasusDatabase[];
  repositories?: ZerobyteRepository[];
  backups?: Array<DatabasusBackup | ZerobyteBackup>;
  results?: TrackerResult[];
}

function metricValues(
  provider: ContainerMetricProvider,
  data: MetricData,
  locale: string,
): Record<string, string | number | null> {
  switch (provider) {
    case "immich": {
      const storage = data.statistics?.storage;
      return {
        ...data.statistics,
        storage: typeof storage === "number" ? formatBytes(storage, locale) : (storage ?? null),
      };
    }
    case "adguard":
      return {
        queries: data.stats?.queries ?? null,
        blocked: data.stats?.blocked ?? null,
        blockedPercent: data.stats ? `${data.stats.blockedPercent.toLocaleString(locale)}%` : null,
        avgTime: data.stats?.avgMs == null ? null : `${data.stats.avgMs.toLocaleString(locale)} ms`,
      };
    case "traefik": {
      const routers = data.routers ?? [];
      const services = data.services ?? [];
      const up = services.reduce((count, item) => count + item.serversUp, 0);
      const total = services.reduce((count, item) => count + item.serversTotal, 0);
      return {
        routers: `${routers.filter((item) => item.status === "enabled").length}/${routers.length}`,
        services: `${up}/${total}`,
        routersError: routers.filter((item) => item.error).length,
      };
    }
    case "crowdsec": {
      const decisions = data.decisions ?? [];
      return {
        decisions: decisions.length,
        blockedAddresses: new Set(decisions.map((item) => item.value)).size,
      };
    }
    case "databasus": {
      const backups = new Map(
        (data.backups ?? []).flatMap((backup) =>
          "databaseId" in backup ? [[backup.databaseId, backup] as const] : [],
        ),
      );
      return {
        databases: data.databases?.length ?? null,
        completed: [...backups.values()].filter((item) => item.status === "COMPLETED").length,
        failed: [...backups.values()].filter((item) => item.status === "FAILED").length,
      };
    }
    case "zerobyte": {
      const backups = new Map((data.backups ?? []).map((backup) => [backup.id, backup]));
      return {
        repositories: data.repositories?.length ?? null,
        completed: [...backups.values()].filter((item) => item.status === "success").length,
        failed: [...backups.values()].filter((item) => item.status === "error").length,
      };
    }
    case "speedtest-tracker": {
      const last = data.results?.[0];
      const display = (value: number | null | undefined, unit: string) =>
        value == null
          ? null
          : `${value.toLocaleString(locale, { maximumFractionDigits: 1 })} ${unit}`;
      return {
        download: display(last?.downMbps, "Mbps"),
        upload: display(last?.upMbps, "Mbps"),
        ping: display(last?.pingMs, "ms"),
      };
    }
  }
}

function MetricsSummary({
  provider,
  connectionId,
  fields,
}: Exclude<ContainerService, { provider: "homeassistant" }>) {
  const t = useTranslations("container.serviceFields");
  const locale = useLocale();
  const selectedFields = (fields ?? CONTAINER_SERVICE_FIELDS[provider]).slice(
    0,
    CONTAINER_SERVICE_LIMIT,
  );
  const query = new URLSearchParams({ connectionId });
  if (provider === "immich") query.set("kind", "statistics");
  const { data, error } = useServiceData<MetricData>(
    selectedFields.length ? `/api/${provider}?${query}` : null,
    provider === "immich" ? 300_000 : 60_000,
  );
  const values = data ? metricValues(provider, data, locale) : {};
  const number = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
  return (
    <SummaryRow
      error={error}
      cells={selectedFields.map((key) => {
        const value = values[key];
        return {
          key,
          label: t(key),
          value: typeof value === "number" ? number.format(value) : (value ?? "—"),
        };
      })}
    />
  );
}

export function ContainerServiceRow({ service }: { service: ContainerService }) {
  return service.provider === "homeassistant" ? (
    <HomeAssistantSummary key={service.connectionId} {...service} />
  ) : (
    <MetricsSummary {...service} />
  );
}
