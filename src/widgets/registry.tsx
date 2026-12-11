"use client";

import type { ConnectionOption } from "@/components/grid/grid-board";
import type { WidgetType } from "@/lib/widgets";
import { ClockWidget } from "@/widgets/clock";
import { ContainerWidget } from "@/widgets/container";
import { FamileeWidget } from "@/widgets/familee";
import { FinappWidget } from "@/widgets/finapp";
import {
  FinappAddWidget,
  FinappBalanceWidget,
  FinappBudgetsWidget,
  FinappCategoriesWidget,
  FinappDebtsWidget,
  FinappMonthWidget,
  FinappUpcomingWidget,
} from "@/widgets/finapp-widgets";
import { HomeAssistantWidget } from "@/widgets/homeassistant";
import { LinkWidget } from "@/widgets/link";
import { NoteWidget } from "@/widgets/note";
import { StatusWidget } from "@/widgets/status";
import { SystemWidget } from "@/widgets/system";
import { WeatherWidget } from "@/widgets/weather";

export function WidgetView({
  type,
  config,
  id,
  connections = [],
}: {
  type: WidgetType;
  config: Record<string, unknown>;
  id?: string;
  /** The user's connections; a widget that points at one (for example the host of "System"). */
  connections?: ConnectionOption[];
}) {
  switch (type) {
    case "link":
      return <LinkWidget config={config} />;
    case "note":
      return <NoteWidget config={config} />;
    case "clock":
      return <ClockWidget config={config} />;
    case "status":
      return <StatusWidget config={config} id={id} />;
    case "container":
      return <ContainerWidget config={config} />;
    case "system":
      return <SystemWidget config={config} connections={connections} />;
    case "familee":
      return <FamileeWidget config={config} />;
    case "homeassistant":
      return <HomeAssistantWidget config={config} />;
    case "weather":
      return <WeatherWidget config={config} />;
    case "finapp":
      return <FinappWidget config={config} />;
    case "finapp-balance":
      return <FinappBalanceWidget config={config} />;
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
  }
}
