"use client";

import "gridstack/dist/gridstack.min.css";

import type { GridStack } from "gridstack";
import { useEffect, useRef, useState } from "react";
import { t } from "@/lib/i18n";
import { defaultWidgetConfig, WIDGET_TYPES, type WidgetData, type WidgetType } from "@/lib/widgets";
import { WIDGET_LABELS } from "@/widgets/registry";
import { WidgetCard } from "./widget-card";

export interface ConnectionOption {
  id: string;
  providerId: string;
  baseUrl: string;
}

const toolButtonClass =
  "rounded-md border border-black/10 px-3 py-1.5 text-sm transition-colors hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10";

/** Каноническая раскладка (desktop). Узкие экраны — автоматический рефлоу. */
const DEFAULT_COLUMNS = 12;

/** Атрибуты gs-* для gridstack (не входят в типы React, поэтому отдаём спредом). */
function widgetAttrs(item: WidgetData): Record<string, string | number> {
  return {
    "gs-id": item.id,
    "gs-x": item.layout.x,
    "gs-y": item.layout.y,
    "gs-w": item.layout.w,
    "gs-h": item.layout.h,
  };
}

export function GridBoard({
  pageId,
  initialWidgets,
  connections,
}: {
  pageId: string;
  initialWidgets: WidgetData[];
  connections: ConnectionOption[];
}) {
  const [widgets, setWidgets] = useState<WidgetData[]>(initialWidgets);
  const gridEl = useRef<HTMLDivElement>(null);
  const grid = useRef<GridStack | null>(null);
  const widgetsRef = useRef<WidgetData[]>(initialWidgets);
  const saveTimer = useRef<number | null>(null);
  widgetsRef.current = widgets;

  // biome-ignore lint/correctness/useExhaustiveDependencies: сетка инициализируется один раз
  useEffect(() => {
    let disposed = false;
    void (async () => {
      const { GridStack } = await import("gridstack");
      if (disposed || !gridEl.current) return;
      const instance = GridStack.init(
        {
          column: DEFAULT_COLUMNS,
          cellHeight: 90,
          margin: 8,
          mode: "top",
          draggable: { handle: ".widget-handle", cancel: ".widget-no-drag" },
          columnOpts: {
            breakpointForWindow: true,
            breakpoints: [
              { w: 640, c: 1 },
              { w: 1024, c: 6 },
              { w: 1440, c: DEFAULT_COLUMNS },
            ],
          },
        },
        gridEl.current,
      );
      if (!instance) return;
      grid.current = instance;
      instance.on("change", () => {
        // Сохраняем только каноническую 12-колоночную раскладку: рефлоу на
        // узких экранах не должен перезаписывать desktop-раскладку.
        if (instance.getColumn() === DEFAULT_COLUMNS) scheduleSave();
      });
      syncWidgets();
    })();
    return () => {
      disposed = true;
      grid.current?.destroy(false);
      grid.current = null;
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: реагируем на изменение списка виджетов
  useEffect(() => {
    syncWidgets();
  }, [widgets]);

  /** Регистрирует в gridstack ещё не известные ему элементы-виджеты. */
  function syncWidgets() {
    const instance = grid.current;
    if (!instance || !gridEl.current) return;
    const known = new Set<HTMLElement>(instance.getGridItems());
    for (const item of widgetsRef.current) {
      const el = gridEl.current.querySelector<HTMLElement>(`[gs-id="${item.id}"]`);
      if (!el || known.has(el)) continue;
      instance.makeWidget(el);
      (
        instance as unknown as { refreshDragHandles?: (el: HTMLElement) => void }
      ).refreshDragHandles?.(el);
    }
  }

  function scheduleSave() {
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void saveLayout(), 600);
  }

  async function saveLayout() {
    const instance = grid.current;
    if (!instance) return;
    const saved = instance.save(false) as Array<{
      id?: string;
      x?: number;
      y?: number;
      w?: number;
      h?: number;
    }>;
    const items = saved
      .filter((n) => n.id)
      .map((n) => ({ id: n.id as string, x: n.x ?? 0, y: n.y ?? 0, w: n.w ?? 1, h: n.h ?? 1 }));
    await fetch(`/api/pages/${pageId}/layout`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ items }),
    });
  }

  async function addWidget(type: WidgetType) {
    const res = await fetch(`/api/pages/${pageId}/widgets`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type, config: defaultWidgetConfig(type), layout: { w: 3, h: 2 } }),
    });
    if (!res.ok) return;
    const { widget } = (await res.json()) as { widget: WidgetData };
    setWidgets((prev) => [...prev, widget]);
  }

  async function deleteWidget(id: string) {
    const res = await fetch(`/api/widgets/${id}`, { method: "DELETE" });
    if (!res.ok) return;
    const el = gridEl.current?.querySelector<HTMLElement>(`[gs-id="${id}"]`);
    if (grid.current && el) grid.current.removeWidget(el, false);
    setWidgets((prev) => prev.filter((w) => w.id !== id));
  }

  function updateWidget(updated: WidgetData) {
    setWidgets((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="widget-no-drag flex flex-wrap items-center gap-2">
        <span className="text-sm opacity-60">{t("builder.add")}:</span>
        {WIDGET_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            className={toolButtonClass}
            onClick={() => void addWidget(type)}
          >
            {WIDGET_LABELS[type]}
          </button>
        ))}
      </div>

      <div ref={gridEl} className="grid-stack">
        {widgets.map((item) => (
          <div key={item.id} className="grid-stack-item" {...widgetAttrs(item)}>
            <div className="grid-stack-item-content">
              <WidgetCard
                widget={item}
                connections={connections}
                onUpdate={updateWidget}
                onDelete={(id) => void deleteWidget(id)}
              />
            </div>
          </div>
        ))}
      </div>

      {widgets.length === 0 && <p className="text-sm opacity-60">{t("builder.empty")}</p>}
    </div>
  );
}
