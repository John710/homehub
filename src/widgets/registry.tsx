"use client";

import type { ConnectionOption } from "@/components/grid/grid-board";
import { readContainerWidgets, type WidgetType } from "@/lib/widgets";
import { ChecklistWidget } from "@/widgets/checklist";
import { ClockWidget } from "@/widgets/clock";
import { ContainerWidget } from "@/widgets/container";
import { FamileeWidget } from "@/widgets/familee";
import {
  FinappAccountsWidget,
  FinappAddWidget,
  FinappBalanceWidget,
  FinappBudgetsWidget,
  FinappCategoriesWidget,
  FinappDebtsWidget,
  FinappMonthWidget,
  FinappUpcomingWidget,
} from "@/widgets/finapp-widgets";
import { ForkopWidget } from "@/widgets/forkop";
import {
  HaCameraWidget,
  HaIconsWidget,
  HaListWidget,
  HaSensorWidget,
  HaSwitchWidget,
} from "@/widgets/homeassistant-widgets";
import { ImmichWidget } from "@/widgets/immich";
import { LinkWidget } from "@/widgets/link";
import { NoteAddWidget, NoteWidget } from "@/widgets/note";
import { OpenwrtWidget } from "@/widgets/openwrt";
import { ProxmoxWidget } from "@/widgets/proxmox";
import {
  ProxmoxBackupsWidget,
  ProxmoxGuestWidget,
  ProxmoxHaWidget,
  ProxmoxInfoWidget,
  ProxmoxNetworkWidget,
  ProxmoxNodeWidget,
  ProxmoxReplicationWidget,
  ProxmoxRrdWidget,
  ProxmoxStorageWidget,
  ProxmoxTasksWidget,
} from "@/widgets/proxmox-widgets";
import {
  AdguardWidget,
  CrowdsecWidget,
  DatabasusWidget,
  TraefikWidget,
  ZerobyteWidget,
} from "@/widgets/services-widgets";
import { SpeedtestWidget } from "@/widgets/speedtest";
import { StatusWidget } from "@/widgets/status";
import { SystemWidget } from "@/widgets/system";
import { ThreeXuiWidget } from "@/widgets/three-x-ui";
import { ThreeXuiStatsWidget } from "@/widgets/three-x-ui-stats";
import { WeatherWidget } from "@/widgets/weather";

export function WidgetView({
  type,
  config,
  id,
  connections = [],
  onConfigChange,
}: {
  type: WidgetType;
  config: Record<string, unknown>;
  /** The user's connections; a widget that points at one (for example the host of "System"). */
  connections?: ConnectionOption[];
  id?: string;
  onConfigChange?: (config: Record<string, unknown>) => void;
}) {
  switch (type) {
    case "link":
      return <LinkWidget config={config} />;
    case "note":
      return <NoteWidget config={config} />;
    case "note-add":
      return <NoteAddWidget config={config} />;
    case "checklist":
      return <ChecklistWidget config={config} id={id} onConfigChange={onConfigChange} />;
    case "clock":
      return <ClockWidget config={config} />;
    case "status":
      return <StatusWidget config={config} id={id} />;
    case "container":
      return (
        <ContainerWidget config={config}>
          {readContainerWidgets(config).map((embedded) => (
            <section
              key={embedded.id}
              className="h-48 min-h-0 overflow-auto rounded-box border border-base-300 bg-base-100 p-2"
            >
              <WidgetView type={embedded.type} config={embedded.config} connections={connections} />
            </section>
          ))}
        </ContainerWidget>
      );
    case "system":
      return <SystemWidget config={config} connections={connections} />;
    case "familee":
      return <FamileeWidget config={config} />;
    case "homeassistant-switch":
      return <HaSwitchWidget config={config} />;
    case "homeassistant-sensor":
      return <HaSensorWidget config={config} />;
    case "homeassistant-list":
      return <HaListWidget config={config} />;
    case "homeassistant-icons":
      return <HaIconsWidget config={config} />;
    case "homeassistant-camera":
      return <HaCameraWidget config={config} />;
    case "weather":
      return <WeatherWidget config={config} />;
    case "finapp-balance":
      return <FinappBalanceWidget config={config} />;
    case "finapp-accounts":
      return <FinappAccountsWidget config={config} />;
    case "finapp-month":
      return <FinappMonthWidget config={config} />;
    case "finapp-categories":
      return <FinappCategoriesWidget config={config} />;
    case "finapp-budgets":
      return <FinappBudgetsWidget config={config} />;
    case "finapp-debts":
      return <FinappDebtsWidget config={config} />;
    case "finapp-upcoming":
      return <FinappUpcomingWidget config={config} />;
    case "finapp-add":
      return <FinappAddWidget config={config} />;
    case "proxmox":
      return <ProxmoxWidget config={config} />;
    case "proxmox-node":
      return <ProxmoxNodeWidget config={config} />;
    case "proxmox-guest":
      return <ProxmoxGuestWidget config={config} />;
    case "proxmox-storage":
      return <ProxmoxStorageWidget config={config} />;
    case "proxmox-tasks":
      return <ProxmoxTasksWidget config={config} />;
    case "proxmox-backups":
      return <ProxmoxBackupsWidget config={config} />;
    case "proxmox-info":
      return <ProxmoxInfoWidget config={config} />;
    case "proxmox-rrd":
      return <ProxmoxRrdWidget config={config} />;
    case "proxmox-replication":
      return <ProxmoxReplicationWidget config={config} />;
    case "proxmox-ha":
      return <ProxmoxHaWidget config={config} />;
    case "proxmox-network":
      return <ProxmoxNetworkWidget config={config} />;
    case "speedtest":
      return <SpeedtestWidget config={config} />;
    case "traefik":
      return <TraefikWidget config={config} />;
    case "crowdsec":
      return <CrowdsecWidget config={config} />;
    case "databasus":
      return <DatabasusWidget config={config} />;
    case "zerobyte":
      return <ZerobyteWidget config={config} />;
    case "adguard":
      return <AdguardWidget config={config} />;
    case "openwrt":
      return <OpenwrtWidget config={config} />;
    case "3x-ui":
      return <ThreeXuiWidget config={config} />;
    case "3x-ui-stats":
      return <ThreeXuiStatsWidget config={config} />;
    case "immich":
      return <ImmichWidget config={config} />;
    case "forkop":
      return <ForkopWidget config={config} />;
    default:
      // A type from an older page that no longer exists: an empty card the owner can delete.
      return null;
  }
}
