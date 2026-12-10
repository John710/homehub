"use client";

import "gridstack/dist/gridstack.min.css";

import type { GridStack } from "gridstack";
import { Check, Pencil, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useConfirm } from "@/components/providers/confirm-provider";
import { cardsHeight, findFreeSlot, linkListHeight } from "@/lib/layout";
import { WIDGET_TYPES, type WidgetData, type WidgetType } from "@/lib/widgets";
import { WIDGET_LABELS } from "@/widgets/registry";
import { WidgetCard } from "./widget-card";
import { WidgetEditor } from "./widget-editor";

export interface ConnectionOption {
  id: string;
  providerId: string;
  baseUrl: string;
  name?: string;
}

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
  const t = useTranslations();
  const confirm = useConfirm();
  const [widgets, setWidgets] = useState<WidgetData[]>(initialWidgets);
  // Просмотр/редактирование как в Home Assistant: виджеты меняются только в режиме правки.
  const [editing, setEditing] = useState(false);
  // Были ли изменения за сессию правки — чтобы спросить подтверждение на «Готово».
  const [dirty, setDirty] = useState(false);
  // Открыто ли окно выбора типа виджета (кнопка «Добавить»).
  const [picker, setPicker] = useState(false);
  // Создание виджета: тип и первая свободная ячейка; форма открывается сразу.
  const [create, setCreate] = useState<{
    type: WidgetType;
    layout: { x: number; y: number; w: number; h: number };
  } | null>(null);
  const gridEl = useRef<HTMLDivElement>(null);
  const grid = useRef<GridStack | null>(null);
  const widgetsRef = useRef<WidgetData[]>(initialWidgets);
  const saveTimer = useRef<number | null>(null);
  const editingRef = useRef(false);
  // id, уже превращённые в виджеты gridstack (чтобы не делать makeWidget повторно).
  const madeIds = useRef<Set<string>>(new Set());
  // Последняя подгонка авто-высоты: ширина и подпись содержимого, чтобы не перебивать ручной ресайз.
  const fitRef = useRef<Map<string, { w: number; key: string }>>(new Map());
  widgetsRef.current = widgets;
  editingRef.current = editing;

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
          resizable: { handles: "se" },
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
      // В просмотре сетка статична; если правку включили до инициализации — учитываем это.
      instance.setStatic(!editingRef.current);
      grid.current = instance;
      // Существующие элементы приняты при инициализации; если нет — сделаем их сами.
      madeIds.current = new Set(widgetsRef.current.map((w) => w.id));
      if (instance.engine.nodes.length === 0) madeIds.current.clear();
      instance.on("change", () => {
        if (instance.getColumn() === DEFAULT_COLUMNS) scheduleSave();
        refreshAutoHeight();
      });
      syncWidgets();
      refreshAutoHeight();
    })();
    return () => {
      disposed = true;
      grid.current?.destroy(false);
      grid.current = null;
    };
  }, []);

  // Синхронизируем режим правки с сеткой.
  useEffect(() => {
    grid.current?.setStatic(!editing);
  }, [editing]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: реагируем на изменение списка виджетов
  useEffect(() => {
    syncWidgets();
    refreshAutoHeight();
  }, [widgets]);

  /** Растит (или сжимает) высоту виджетов-ссылок под фактическую высоту содержимого. */
  function refreshAutoHeight() {
    const instance = grid.current;
    if (!instance || !gridEl.current) return;
    const containerWidth = gridEl.current.clientWidth;
    if (containerWidth <= 0) return;
    const colWidth = containerWidth / DEFAULT_COLUMNS;
    const CELL = 90;
    const MARGIN = 8;
    const CONTENT_PADDING = 8;
    for (const item of widgetsRef.current) {
      if (item.type !== "link") continue;
      const el = gridEl.current.querySelector<HTMLElement>(`[gs-id="${item.id}"]`);
      if (!el) continue;
      const node = instance.engine.nodes.find((n) => n.el === el);
      if (!node || typeof node.w !== "number") continue;
      const count = Array.isArray(item.config.links) ? item.config.links.length : 0;
      const key = `${item.config.view ?? "cards"}:${count}`;
      const last = fitRef.current.get(item.id);
      // Подгоняем только при смене ширины или содержимого; ручную высоту не перебиваем.
      if (last && last.w === node.w && last.key === key) continue;
      fitRef.current.set(item.id, { w: node.w, key });
      const inner = el.querySelector<HTMLElement>(".hh-links");
      const measured = inner ? Math.ceil(inner.getBoundingClientRect().height) : 0;
      const desired =
        measured > 0
          ? Math.max(1, Math.ceil((measured + CONTENT_PADDING + MARGIN) / (CELL + MARGIN)))
          : item.config.view === "list"
            ? linkListHeight(count)
            : cardsHeight(count, node.w * colWidth);
      if (node.h !== desired) instance.update(el, { h: desired });
    }
  }

  /** Регистрирует в gridstack ещё не известные ему элементы-виджеты. */
  function syncWidgets() {
    const instance = grid.current;
    if (!instance || !gridEl.current) return;
    for (const item of widgetsRef.current) {
      if (madeIds.current.has(item.id)) continue;
      const el = gridEl.current.querySelector<HTMLElement>(`[gs-id="${item.id}"]`);
      if (!el) continue;
      instance.makeWidget(el, {
        id: item.id,
        x: item.layout.x,
        y: item.layout.y,
        w: item.layout.w,
        h: item.layout.h,
      });
      // makeWidget не всегда готовит ручки drag/resize — в правке переподготовим.
      if (editingRef.current) instance.setStatic(false);
      (
        instance as unknown as { refreshDragHandles?: (el: HTMLElement) => void }
      ).refreshDragHandles?.(el);
      madeIds.current.add(item.id);
    }
  }

  function scheduleSave() {
    if (editingRef.current) setDirty(true);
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

  /** Открывает форму нового виджета; место — первая свободная ячейка. */
  function openCreate(type: WidgetType) {
    const existing = widgetsRef.current.map((w) => ({
      x: w.layout.x,
      y: w.layout.y,
      w: w.layout.w,
      h: w.layout.h,
    }));
    // У часов карточка квадратная; контейнеру нужно чуть больше места.
    const [w, h] = type === "clock" ? [3, 3] : type === "container" ? [4, 3] : [3, 2];
    setCreate({ type, layout: findFreeSlot(existing, w, h) });
  }

  async function deleteWidget(id: string) {
    const res = await fetch(`/api/widgets/${id}`, { method: "DELETE" });
    if (!res.ok) return;
    const el = gridEl.current?.querySelector<HTMLElement>(`[gs-id="${id}"]`);
    if (grid.current && el) grid.current.removeWidget(el, false);
    madeIds.current.delete(id);
    fitRef.current.delete(id);
    setWidgets((prev) => prev.filter((w) => w.id !== id));
    setDirty(true);
  }

  function updateWidget(updated: WidgetData) {
    setWidgets((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
    setDirty(true);
  }

  /** Включить/выключить правку. На выходе, если были изменения, спрашиваем подтверждение. */
  async function toggleEditing() {
    if (!editing) {
      setDirty(false);
      setEditing(true);
      return;
    }
    if (dirty && !(await confirm({ description: t("builder.confirmDone") }))) return;
    setEditing(false);
  }

  const hasFamilee = connections.some((c) => c.providerId === "familee");

  return (
    <div className="flex flex-col gap-4">
      <div ref={gridEl} className="grid-stack">
        {widgets.map((item) => (
          <div key={item.id} className="grid-stack-item" {...widgetAttrs(item)}>
            <div className="grid-stack-item-content">
              <WidgetCard
                widget={item}
                connections={connections}
                editing={editing}
                onUpdate={updateWidget}
                onDelete={(id) => void deleteWidget(id)}
              />
            </div>
          </div>
        ))}
      </div>

      {widgets.length === 0 && (
        <p className="text-base-content/60 text-sm">
          {editing ? t("builder.empty") : t("builder.emptyView")}
        </p>
      )}

      {create && (
        <WidgetEditor
          pageId={pageId}
          type={create.type}
          layout={create.layout}
          connections={connections}
          onClose={() => setCreate(null)}
          onSaved={(saved) => {
            setWidgets((prev) => [...prev, saved]);
            setCreate(null);
            setDirty(true);
          }}
        />
      )}

      {/* Кнопки внизу по центру: «Добавить» появляется в режиме правки над «Готово». */}
      <div className="widget-no-drag fixed bottom-6 left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-2">
        {editing && (
          <button
            type="button"
            className="btn btn-secondary gap-2 shadow-lg"
            onClick={() => setPicker(true)}
          >
            <Plus className="size-5" />
            <span className="hidden sm:inline">{t("builder.add")}</span>
          </button>
        )}
        <button
          type="button"
          className="btn btn-primary gap-2 shadow-lg"
          onClick={() => void toggleEditing()}
          title={editing ? t("builder.done") : t("builder.editPage")}
        >
          {editing ? <Check className="size-5" /> : <Pencil className="size-5" />}
          <span className="hidden sm:inline">
            {editing ? t("builder.done") : t("builder.editPage")}
          </span>
        </button>
      </div>

      {picker && (
        // biome-ignore lint/a11y/noStaticElementInteractions: клик по фону закрывает окно
        <div
          className="widget-no-drag fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPicker(false);
          }}
        >
          <div className="flex w-full max-w-sm flex-col gap-2 rounded-box border border-base-300 bg-base-100 p-4 shadow-lg">
            <h2 className="font-semibold text-base">{t("builder.add")}</h2>
            <div className="flex flex-col gap-1">
              {WIDGET_TYPES.filter(
                (type) => (type !== "birthdays" && type !== "familee") || hasFamilee,
              ).map((type) => (
                <button
                  key={type}
                  type="button"
                  className="btn btn-ghost justify-start"
                  onClick={() => {
                    setPicker(false);
                    openCreate(type);
                  }}
                >
                  {WIDGET_LABELS[type]}
                </button>
              ))}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setPicker(false)}
              >
                {t("builder.cancel")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
