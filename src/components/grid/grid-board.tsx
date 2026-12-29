"use client";

import "gridstack/dist/gridstack.min.css";

import type { GridStack } from "gridstack";
import { ArrowLeft, Check, ChevronRight, Pencil, Plus } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "@/components/modal";
import { useConfirm } from "@/components/providers/confirm-provider";
import { cardsHeight, findFreeSlot, linkListHeight } from "@/lib/layout";
import { saveLayoutBatches } from "@/lib/layout-save";
import {
  WIDGET_GROUPS,
  WIDGET_TYPES,
  type WidgetData,
  type WidgetGroup,
  type WidgetType,
} from "@/lib/widgets";
import { WidgetCard } from "./widget-card";

const WidgetEditor = dynamic(() => import("./widget-editor").then((m) => m.WidgetEditor), {
  ssr: false,
});

import { WidgetPreview } from "./widget-preview";

export interface ConnectionOption {
  id: string;
  providerId: string;
  baseUrl: string;
  name?: string;
  /** Agent connections: an uploaded icon (a data URL) and the machine type. */
  icon?: string;
  hostType?: string;
}

/** The canonical layout (desktop). Narrow screens reflow automatically. */
const DEFAULT_COLUMNS = 12;
/** Grid cell height in pixels: shared by gridstack and the skeletons. */
const CELL_HEIGHT = 90;
/** Gap between grid cells in pixels: shared by gridstack and the skeletons. */
const CELL_MARGIN = 8;

/** gs-* attributes for gridstack (not part of the React types, so we spread them). */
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
  // View/edit as in Home Assistant: widgets change only in edit mode.
  const [editing, setEditing] = useState(false);
  // Whether there were changes during the edit session — to ask for confirmation on "Done".
  const [dirty, setDirty] = useState(false);
  // Whether the widget type picker is open (the "Add" button).
  const [picker, setPicker] = useState(false);
  // The picker group opened inside the picker ("finapp"), or null for the top level.
  const [pickerGroup, setPickerGroup] = useState<string | null>(null);
  // Whether the grid is ready (gridstack initialized): skeletons are shown until then.
  const [ready, setReady] = useState(false);
  // The widget the search deep-linked to (#w_<id>): ringed for a couple of seconds.
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const highlightTimer = useRef<number | null>(null);
  // Widget creation: the type and the first free cell; the form opens right away.
  const [create, setCreate] = useState<{
    type: WidgetType;
    layout: { x: number; y: number; w: number; h: number };
  } | null>(null);
  const gridEl = useRef<HTMLDivElement>(null);
  const grid = useRef<GridStack | null>(null);
  const widgetsRef = useRef<WidgetData[]>(initialWidgets);
  const saveTimer = useRef<number | null>(null);
  type LayoutItem = { id: string; x: number; y: number; w: number; h: number };
  const pendingLayout = useRef<LayoutItem[] | null>(null);
  const savingLayout = useRef<Promise<boolean> | null>(null);
  const [saveError, setSaveError] = useState(false);
  const editingRef = useRef(false);
  // ids already turned into gridstack widgets (so we do not call makeWidget again).
  const madeIds = useRef<Set<string>>(new Set());
  // Last auto-height fit: width and content signature, so we do not override a manual resize.
  const fitRef = useRef<Map<string, { w: number; key: string }>>(new Map());
  widgetsRef.current = widgets;
  editingRef.current = editing;

  // biome-ignore lint/correctness/useExhaustiveDependencies: the grid is initialized once
  useEffect(() => {
    let disposed = false;
    const flushLayout = () => {
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
      void saveLayout();
    };
    window.addEventListener("pagehide", flushLayout);
    void (async () => {
      const { GridStack } = await import("gridstack");
      if (disposed || !gridEl.current) return;
      const instance = GridStack.init(
        {
          column: DEFAULT_COLUMNS,
          cellHeight: CELL_HEIGHT,
          margin: CELL_MARGIN,
          mode: "top",
          draggable: { handle: ".widget-handle", cancel: ".widget-no-drag" },
          // Corner plus both edges: a lone SE corner is too easy to miss (and to hit on touch).
          resizable: { handles: "e,s,se" },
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
      // In view mode the grid is static; if editing was enabled before initialization, we account for it.
      instance.setStatic(!editingRef.current);
      grid.current = instance;
      // Existing elements were adopted at initialization; if not, we make them ourselves.
      madeIds.current = new Set(widgetsRef.current.map((w) => w.id));
      if (instance.engine.nodes.length === 0) madeIds.current.clear();
      instance.on("change", () => {
        if (instance.getColumn() === DEFAULT_COLUMNS) scheduleSave();
        refreshAutoHeight();
      });
      syncWidgets();
      refreshAutoHeight();
      setReady(true);
    })();
    return () => {
      disposed = true;
      window.removeEventListener("pagehide", flushLayout);
      // scheduleSave already captured the layout; flushing does not need the grid to remain mounted.
      flushLayout();
      grid.current?.destroy(false);
      grid.current = null;
    };
  }, []);

  // Sync the edit mode with the grid.
  useEffect(() => {
    grid.current?.setStatic(!editing);
  }, [editing]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: we react to the widget list changing
  useEffect(() => {
    syncWidgets();
    refreshAutoHeight();
  }, [widgets]);

  /** Scrolls a widget into view and rings it for a moment (the search deep link into a page). */
  const scrollToWidget = useCallback((widgetId: string) => {
    const el = gridEl.current?.querySelector<HTMLElement>(`[gs-id="${widgetId}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightId(widgetId);
    if (highlightTimer.current !== null) window.clearTimeout(highlightTimer.current);
    highlightTimer.current = window.setTimeout(() => setHighlightId(null), 2500);
  }, []);

  // Deep links (#w_<id> from the search) and the palette's "add a widget" ask.
  useEffect(() => {
    const fromHash = () => {
      const match = window.location.hash.match(/^#w_(.+)$/);
      if (match) scrollToWidget(match[1]);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    const openPicker = () => {
      setEditing(true);
      setPicker(true);
    };
    window.addEventListener("homehub:open-picker", openPicker);
    try {
      if (window.sessionStorage.getItem("homehub:open-picker") === "1") {
        window.sessionStorage.removeItem("homehub:open-picker");
        openPicker();
      }
    } catch {
      // Storage unavailable: the event above still covers an already-mounted board.
    }
    return () => {
      window.removeEventListener("hashchange", fromHash);
      window.removeEventListener("homehub:open-picker", openPicker);
    };
  }, [scrollToWidget]);

  // Once the grid is laid out, a deep link from the search lands in its final place.
  useEffect(() => {
    if (!ready) return;
    const match = window.location.hash.match(/^#w_(.+)$/);
    if (match) scrollToWidget(match[1]);
  }, [ready, scrollToWidget]);

  /** The content signature an auto-height fit watches, or null for widgets that keep their height. */
  function autoHeightKey(item: WidgetData): string | null {
    switch (item.type) {
      case "link":
        return `${item.config.view ?? "cards"}:${Array.isArray(item.config.links) ? item.config.links.length : 0}`;
      case "homeassistant-list":
      case "homeassistant-icons":
        return `entities:${Array.isArray(item.config.entities) ? item.config.entities.length : 0}:${item.config.groupByDomain === true ? "g" : ""}`;
      case "checklist":
        return `items:${Array.isArray(item.config.items) ? item.config.items.length : 0}`;
      default:
        return null;
    }
  }

  /** The height (grid rows) the auto-height types want for their current content and width. */
  function autoHeightRows(item: WidgetData, widthPx: number): number {
    const CELL = 90;
    const MARGIN = 8;
    const ROW_PX = CELL + MARGIN;
    if (item.type === "link") {
      const count = Array.isArray(item.config.links) ? item.config.links.length : 0;
      return item.config.view === "list" ? linkListHeight(count) : cardsHeight(count, widthPx);
    }
    if (item.type === "checklist") {
      const count = Array.isArray(item.config.items) ? item.config.items.length : 0;
      return Math.max(2, Math.ceil((count * 32 + 48) / ROW_PX));
    }
    // Home Assistant list/icons: the count is in the config, the rows/tile rows follow from it.
    const entities = (Array.isArray(item.config.entities) ? item.config.entities : []).filter(
      (entity): entity is string => typeof entity === "string",
    );
    const grouped = item.config.groupByDomain === true;
    const sectionCount = grouped ? new Set(entities.map((id) => id.split(".")[0] ?? "")).size : 0;
    if (item.type === "homeassistant-list") {
      return Math.max(2, Math.ceil((entities.length * 36 + sectionCount * 22 + 56) / ROW_PX));
    }
    const cols = Math.max(1, Math.floor((widthPx + 4) / 80));
    const perSection = grouped
      ? [...new Set(entities.map((id) => id.split(".")[0] ?? ""))].reduce(
          (rows, domain) =>
            rows +
            Math.ceil(entities.filter((id) => (id.split(".")[0] ?? "") === domain).length / cols),
          0,
        )
      : Math.ceil(entities.length / cols);
    return Math.max(2, Math.ceil((perSection * 68 + sectionCount * 22 + 40) / ROW_PX));
  }

  /** Grows (or shrinks) the height of the auto-height widgets to fit their content. */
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
      const key = autoHeightKey(item);
      if (!key) continue;
      const el = gridEl.current.querySelector<HTMLElement>(`[gs-id="${item.id}"]`);
      if (!el) continue;
      const node = instance.engine.nodes.find((n) => n.el === el);
      if (!node || typeof node.w !== "number") continue;
      const last = fitRef.current.get(item.id);
      // We fit only when the width or content changes; we do not override a manual height.
      if (last && last.w === node.w && last.key === key) continue;
      fitRef.current.set(item.id, { w: node.w, key });
      let desired: number;
      if (item.type === "link") {
        const inner = el.querySelector<HTMLElement>(".hh-links");
        const measured = inner ? Math.ceil(inner.getBoundingClientRect().height) : 0;
        desired =
          measured > 0
            ? Math.max(1, Math.ceil((measured + CONTENT_PADDING + MARGIN) / (CELL + MARGIN)))
            : autoHeightRows(item, node.w * colWidth);
      } else {
        desired = autoHeightRows(item, node.w * colWidth);
      }
      if (node.h !== desired) instance.update(el, { h: desired });
    }
  }

  /** Registers widget elements that gridstack does not know about yet. */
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
      // makeWidget does not always prepare drag/resize handles — we re-prepare them in edit mode.
      if (editingRef.current) instance.setStatic(false);
      (
        instance as unknown as { refreshDragHandles?: (el: HTMLElement) => void }
      ).refreshDragHandles?.(el);
      madeIds.current.add(item.id);
    }
  }

  function scheduleSave() {
    if (editingRef.current) setDirty(true);
    const saved = grid.current?.save(false) as Array<Partial<LayoutItem>> | undefined;
    if (saved)
      pendingLayout.current = saved
        .filter((item) => item.id)
        .map((item) => ({
          id: item.id as string,
          x: item.x ?? 0,
          y: item.y ?? 0,
          w: item.w ?? 1,
          h: item.h ?? 1,
        }));
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void saveLayout(), 600);
  }

  function saveLayout(): Promise<boolean> {
    if (savingLayout.current) return savingLayout.current;
    if (!pendingLayout.current) return Promise.resolve(true);
    savingLayout.current = (async () => {
      try {
        while (pendingLayout.current) {
          const items = pendingLayout.current;
          await saveLayoutBatches(pageId, items);
          if (pendingLayout.current === items) pendingLayout.current = null;
        }
        setSaveError(false);
        return true;
      } catch {
        setSaveError(true);
        return false;
      } finally {
        savingLayout.current = null;
      }
    })();
    return savingLayout.current;
  }

  /** Opens the new-widget form; the position is the first free cell. */
  function openCreate(type: WidgetType) {
    const existing = widgetsRef.current.map((w) => ({
      x: w.layout.x,
      y: w.layout.y,
      w: w.layout.w,
      h: w.layout.h,
    }));
    // A sensible starting size per type; the owner resizes from there.
    const sizes: Partial<Record<WidgetType, [number, number]>> = {
      clock: [3, 3],
      container: [4, 3],
      system: [4, 3],
      weather: [4, 3],
      status: [4, 3],
      familee: [3, 3],
      fitapp: [3, 3],
      checklist: [3, 3],
      "finapp-accounts": [3, 3],
      "finapp-categories": [3, 3],
      "finapp-budgets": [3, 3],
      "finapp-upcoming": [3, 3],
      "homeassistant-switch": [3, 3],
      "homeassistant-sensor": [3, 2],
      "homeassistant-list": [4, 4],
      "homeassistant-icons": [4, 3],
      "homeassistant-camera": [4, 3],
      proxmox: [4, 4],
      openwrt: [3, 4],
      "3x-ui": [4, 3],
      immich: [4, 3],
      forkop: [3, 4],
      "3x-ui-stats": [4, 4],
      "proxmox-node": [3, 3],
      "proxmox-guest": [3, 4],
      "proxmox-storage": [4, 3],
      "proxmox-tasks": [4, 4],
      "proxmox-backups": [4, 4],
      "proxmox-info": [3, 2],
      "proxmox-rrd": [4, 4],
      "proxmox-replication": [4, 3],
      "proxmox-ha": [4, 3],
      "proxmox-network": [4, 4],
      speedtest: [3, 2],
      traefik: [4, 4],
      crowdsec: [4, 3],
      databasus: [4, 4],
      zerobyte: [3, 3],
    };
    const [w, h] = sizes[type] ?? [3, 2];
    setCreate({ type, layout: findFreeSlot(existing, w, h) });
  }

  /** Duplicates a widget at the first free cell, with the same type and settings. */
  async function duplicateWidget(source: WidgetData) {
    const existing = widgetsRef.current.map((w) => ({
      x: w.layout.x,
      y: w.layout.y,
      w: w.layout.w,
      h: w.layout.h,
    }));
    const layout = findFreeSlot(existing, source.layout.w, source.layout.h);
    const res = await fetch(`/api/pages/${pageId}/widgets`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: source.type, config: source.config, layout }),
    });
    if (!res.ok) return;
    const { widget: saved } = (await res.json()) as { widget: WidgetData };
    setWidgets((prev) => [...prev, saved]);
    setDirty(true);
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

  /** Toggle editing. On exit, if there were changes, we ask for confirmation. */
  async function toggleEditing() {
    if (!editing) {
      setDirty(false);
      setEditing(true);
      return;
    }
    if (dirty && !(await confirm({ description: t("builder.confirmDone") }))) return;
    if (!(await saveLayout())) return;
    setEditing(false);
  }

  const hasFamilee = connections.some((c) => c.providerId === "familee");
  const hasHomeAssistant = connections.some((c) => c.providerId === "homeassistant");
  const hasFinapp = connections.some((c) => c.providerId === "finapp");
  const hasFitApp = connections.some((c) => c.providerId === "fitapp");

  /** Whether a widget type is offered in the picker at all (connection-gated types, the legacy combined ones). */
  function typeAvailable(type: WidgetType): boolean {
    // The familee, Home Assistant and finapp widgets are offered only with a connection.
    // Each finapp block and each Home Assistant arrangement is its own widget, grouped under
    // one card per project.
    if (type === "familee") return hasFamilee;
    if (type === "fitapp") return hasFitApp;
    if (type.startsWith("finapp-")) return hasFinapp;
    if (type.startsWith("homeassistant-")) return hasHomeAssistant;
    return true;
  }

  // The picker's top level, in type order: single widgets and one card per available group,
  // standing where its first member stands.
  type PickerEntry = { kind: "type"; type: WidgetType } | { kind: "group"; group: WidgetGroup };
  const pickerEntries: PickerEntry[] = [];
  for (const type of WIDGET_TYPES) {
    const group = WIDGET_GROUPS.find((g) => (g.types as readonly string[]).includes(type));
    if (group) {
      const offered = group.types.some((member) => typeAvailable(member));
      const placed = pickerEntries.some(
        (entry) => entry.kind === "group" && entry.group.id === group.id,
      );
      if (offered && !placed) pickerEntries.push({ kind: "group", group });
      continue;
    }
    if (typeAvailable(type)) pickerEntries.push({ kind: "type", type });
  }
  const activeGroup = pickerGroup
    ? WIDGET_GROUPS.find((group) => group.id === pickerGroup)
    : undefined;

  /** Closes the picker and forgets the group it was opened into. */
  function closePicker() {
    setPicker(false);
    setPickerGroup(null);
  }

  /** One widget card in the picker. */
  function pickerTypeCard(type: WidgetType) {
    return (
      <button
        key={type}
        type="button"
        className="flex flex-col items-start gap-2 rounded-box border border-base-300 bg-base-100 p-2 text-left transition hover:border-primary hover:bg-base-200/60"
        onClick={() => {
          closePicker();
          openCreate(type);
        }}
      >
        <span className="flex h-14 w-full items-center justify-center rounded-field bg-base-200/60 p-2">
          <WidgetPreview type={type} />
        </span>
        <span className="w-full truncate font-medium text-xs">{t(`widgetType.${type}`)}</span>
      </button>
    );
  }

  /** A project group's card: its mark, its name and a chevron into the group's own picker. */
  function pickerGroupCard(group: WidgetGroup) {
    return (
      <button
        key={group.id}
        type="button"
        className="flex flex-col items-start gap-2 rounded-box border border-base-300 bg-base-100 p-2 text-left transition hover:border-primary hover:bg-base-200/60"
        onClick={() => setPickerGroup(group.id)}
      >
        <span className="flex h-14 w-full items-center justify-center rounded-field bg-base-200/60 p-2">
          <WidgetPreview type={group.types[0]} />
        </span>
        <span className="flex w-full items-center gap-1 font-medium text-xs">
          <span className="min-w-0 flex-1 truncate">{t(`widgetType.${group.id}`)}</span>
          <ChevronRight className="size-3.5 shrink-0 text-base-content/40" aria-hidden />
        </span>
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {saveError && (
        <p role="alert" className="text-error text-sm">
          {t("common.genericError")}
        </p>
      )}
      {(() => {
        const rowsHeight = widgets.reduce(
          (max, item) => Math.max(max, (item.layout.y + item.layout.h) * CELL_HEIGHT),
          0,
        );
        return (
          <div className="relative" style={ready ? undefined : { minHeight: rowsHeight }}>
            <div ref={gridEl} className={`grid-stack ${ready ? "" : "invisible"}`}>
              {widgets.map((item) => (
                <div key={item.id} className="grid-stack-item" {...widgetAttrs(item)}>
                  <div
                    className={`grid-stack-item-content ${highlightId === item.id ? "rounded-box ring-2 ring-primary ring-offset-2 ring-offset-base-100 transition-shadow" : ""}`}
                  >
                    <WidgetCard
                      widget={item}
                      connections={connections}
                      editing={editing}
                      onUpdate={updateWidget}
                      onDelete={(id) => void deleteWidget(id)}
                      onDuplicate={(widget) => void duplicateWidget(widget)}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Skeletons in the widget positions until the grid is ready (no top-left pile-up). */}
            {!ready && widgets.length > 0 && (
              <div
                className="absolute inset-x-0 top-0"
                style={{ height: rowsHeight }}
                aria-hidden="true"
              >
                {widgets.map((item) => (
                  <div
                    key={item.id}
                    className="absolute animate-pulse rounded-box bg-base-200"
                    style={{
                      left: `calc(${(item.layout.x / DEFAULT_COLUMNS) * 100}% + ${CELL_MARGIN / 2}px)`,
                      top: item.layout.y * CELL_HEIGHT + CELL_MARGIN / 2,
                      width: `calc(${(item.layout.w / DEFAULT_COLUMNS) * 100}% - ${CELL_MARGIN}px)`,
                      height: item.layout.h * CELL_HEIGHT - CELL_MARGIN,
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })()}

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

      {/* Buttons on the right, centered in the footer bar: "Add" appears in edit mode above "Done". */}
      <div className="widget-no-drag fixed right-4 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-30 flex flex-col items-end gap-2 md:right-6 md:bottom-3">
        {editing && (
          <button
            type="button"
            className="btn btn-secondary gap-2 shadow-lg"
            aria-label={t("builder.add")}
            onClick={() => setPicker(true)}
          >
            <Plus className="size-5" />
            <span className="hidden sm:inline">{t("builder.add")}</span>
          </button>
        )}
        <button
          type="button"
          className="btn btn-primary group gap-0 shadow-lg"
          onClick={() => void toggleEditing()}
          aria-label={editing ? t("builder.done") : t("builder.editPage")}
          title={editing ? t("builder.done") : t("builder.editPage")}
        >
          {editing ? <Check className="size-5" /> : <Pencil className="size-5" />}
          {/* The label is folded away: the button is an icon that opens on hover (or on focus). */}
          <span className="max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-all duration-200 group-hover:ml-2 group-hover:max-w-40 group-hover:opacity-100 group-focus-visible:ml-2 group-focus-visible:max-w-40 group-focus-visible:opacity-100">
            {editing ? t("builder.done") : t("builder.editPage")}
          </span>
        </button>
      </div>

      {picker && (
        <Modal
          title={activeGroup ? t(`widgetType.${activeGroup.id}`) : t("builder.add")}
          size="lg"
          onClose={closePicker}
        >
          {activeGroup ? (
            <>
              <div className="mb-2 flex">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm gap-1"
                  onClick={() => setPickerGroup(null)}
                >
                  <ArrowLeft className="size-4" aria-hidden />
                  {t("common.back")}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {activeGroup.types.filter((type) => typeAvailable(type)).map(pickerTypeCard)}
              </div>
            </>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {pickerEntries.map((entry) =>
                entry.kind === "group" ? pickerGroupCard(entry.group) : pickerTypeCard(entry.type),
              )}
            </div>
          )}
          <div className="flex justify-end">
            <button type="button" className="btn btn-ghost btn-sm" onClick={closePicker}>
              {t("builder.cancel")}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
