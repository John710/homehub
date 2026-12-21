"use client";

/**
 * HomeHub — the "Checklist" widget: a short list of things to tick off.
 *
 * The items live in the widget config (edited in the widget editor); ticking one here saves the
 * whole config back through PATCH /api/widgets/:id, so the state survives a reload. Ticks are
 * optimistic: the tap paints at once, the save follows in the background.
 */

import { ListChecks } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { WidgetCaption } from "@/widgets/widget-caption";

interface ChecklistItem {
  text: string;
  done: boolean;
  index: number;
}

function readItems(config: Record<string, unknown>): ChecklistItem[] {
  if (!Array.isArray(config.items)) return [];
  return config.items
    .map((item) => (item && typeof item === "object" ? (item as Record<string, unknown>) : {}))
    .map((item, index) => ({
      index,
      text: typeof item.text === "string" ? item.text : "",
      done: item.done === true,
    }))
    .filter((item) => item.text.trim() !== "");
}

export function ChecklistWidget({
  config,
  id,
  onConfigChange,
}: {
  config: Record<string, unknown>;
  id?: string;
  onConfigChange?: (config: Record<string, unknown>) => void;
}) {
  const t = useTranslations();
  const title = typeof config.title === "string" ? config.title : "";
  const showTitle = config.showTitle !== false;
  const [items, setItems] = useState<ChecklistItem[]>(() => readItems(config));
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  // The config is the source of truth when it changes elsewhere (the editor saved, a reload).
  useEffect(() => {
    setItems(readItems(config));
  }, [config]);

  async function toggle(index: number) {
    if (pending) return;
    const item = items[index];
    if (!item) return;
    const next = items.map((item, i) => (i === index ? { ...item, done: !item.done } : item));
    setItems(next);
    if (!id) return;
    setPending(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/widgets/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          checklistItem: { index: item.index, text: item.text, done: !item.done },
        }),
      });
      if (!response.ok) throw new Error("Checklist save failed");
      const data = (await response.json()) as { widget: { config: Record<string, unknown> } };
      setItems(readItems(data.widget.config));
      onConfigChange?.(data.widget.config);
    } catch {
      setItems(items);
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex h-full flex-col gap-1 p-1">
      <WidgetCaption
        icon={<ListChecks className="size-4" aria-hidden="true" />}
        title={title || t("widgetType.checklist")}
        showTitle={showTitle}
      />
      {failed && (
        <p role="alert" className="text-error text-xs">
          {t("common.genericError")}
        </p>
      )}
      {items.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-center text-base-content/60 text-sm">
          {t("checklist.empty")}
        </div>
      ) : (
        <ul className="hh-links flex min-h-0 flex-1 flex-col gap-0.5 overflow-auto">
          {items.map((item, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: checklist order is stable, items have no ids
            <li key={index}>
              <label className="widget-no-drag flex cursor-pointer items-center gap-2 rounded-field px-1.5 py-1 hover:bg-base-200">
                <input
                  type="checkbox"
                  className="checkbox checkbox-sm shrink-0"
                  checked={item.done}
                  disabled={pending}
                  onChange={() => void toggle(index)}
                />
                <span
                  className={`min-w-0 flex-1 truncate text-sm ${item.done ? "text-base-content/45 line-through" : ""}`}
                >
                  {item.text}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
