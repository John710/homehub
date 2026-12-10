"use client";

import type { ConnectionOption } from "@/components/grid/grid-board";
import type { WidgetType } from "@/lib/widgets";
import { ClockWidget } from "@/widgets/clock";
import { ContainerWidget } from "@/widgets/container";
import { FamileeWidget } from "@/widgets/familee";
import { FinappWidget } from "@/widgets/finapp";
import { HomeAssistantWidget } from "@/widgets/homeassistant";
import { LinkWidget } from "@/widgets/link";
import { NoteWidget } from "@/widgets/note";
import { StatusWidget } from "@/widgets/status";
import { SystemWidget } from "@/widgets/system";
import { WeatherWidget } from "@/widgets/weather";

export const WIDGET_LABELS: Record<WidgetType, string> = {
  link: "Ссылка",
  note: "Заметка",
  clock: "Часы",
  status: "Статус",
  container: "Контейнер",
  system: "Система",
  familee: "Familee",
  homeassistant: "Home Assistant",
  weather: "Погода",
  finapp: "FinApp",
};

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
  }
}
