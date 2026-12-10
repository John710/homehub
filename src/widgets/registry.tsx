"use client";

import type { ConnectionOption } from "@/components/grid/grid-board";
import type { WidgetType } from "@/lib/widgets";
import { ApiWidget } from "@/widgets/api";
import { BirthdaysWidget } from "@/widgets/birthdays";
import { ClockWidget } from "@/widgets/clock";
import { ContainerWidget } from "@/widgets/container";
import { FamileeWidget } from "@/widgets/familee";
import { InfraWidget } from "@/widgets/infra";
import { LinkWidget } from "@/widgets/link";
import { NoteWidget } from "@/widgets/note";
import { StatusWidget } from "@/widgets/status";
import { SystemWidget } from "@/widgets/system";

export const WIDGET_LABELS: Record<WidgetType, string> = {
  link: "Ссылка",
  note: "Заметка",
  clock: "Часы",
  status: "Аптайм",
  api: "API",
  infra: "Инфра",
  container: "Контейнер",
  birthdays: "Дни рождения",
  system: "Система",
  familee: "familee",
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
    case "api":
      return <ApiWidget config={config} />;
    case "infra":
      return <InfraWidget config={config} />;
    case "container":
      return <ContainerWidget config={config} />;
    case "birthdays":
      return <BirthdaysWidget config={config} />;
    case "system":
      return <SystemWidget config={config} connections={connections} />;
    case "familee":
      return <FamileeWidget config={config} />;
  }
}
