"use client";

import type { WidgetType } from "@/lib/widgets";
import { ApiWidget } from "@/widgets/api";
import { ClockWidget } from "@/widgets/clock";
import { IframeWidget } from "@/widgets/iframe";
import { InfraWidget } from "@/widgets/infra";
import { LinkWidget } from "@/widgets/link";
import { NoteWidget } from "@/widgets/note";
import { StatusWidget } from "@/widgets/status";

export const WIDGET_LABELS: Record<WidgetType, string> = {
  link: "Ссылка",
  note: "Заметка",
  clock: "Часы",
  iframe: "Iframe",
  status: "Статус",
  api: "API",
  infra: "Инфра",
};

export function WidgetView({
  type,
  config,
}: {
  type: WidgetType;
  config: Record<string, unknown>;
}) {
  switch (type) {
    case "link":
      return <LinkWidget config={config} />;
    case "note":
      return <NoteWidget config={config} />;
    case "clock":
      return <ClockWidget config={config} />;
    case "iframe":
      return <IframeWidget config={config} />;
    case "status":
      return <StatusWidget config={config} />;
    case "api":
      return <ApiWidget config={config} />;
    case "infra":
      return <InfraWidget config={config} />;
  }
}
