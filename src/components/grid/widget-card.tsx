"use client";

import { useState } from "react";
import { t } from "@/lib/i18n";
import type { WidgetData } from "@/lib/widgets";
import { WIDGET_LABELS, WidgetView } from "@/widgets/registry";
import type { ConnectionOption } from "./grid-board";
import { WidgetEditor } from "./widget-editor";

const iconButtonClass =
  "rounded px-1.5 py-0.5 text-xs leading-none transition-colors hover:bg-black/10 dark:hover:bg-white/15";

export function WidgetCard({
  widget,
  connections,
  onUpdate,
  onDelete,
}: {
  widget: WidgetData;
  connections: ConnectionOption[];
  onUpdate: (widget: WidgetData) => void;
  onDelete: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-lg border border-black/10 bg-white shadow-sm dark:border-white/15 dark:bg-neutral-900">
      <div className="widget-handle flex cursor-grab items-center justify-between gap-2 border-b border-black/10 px-2 py-1 dark:border-white/15">
        <span className="truncate text-xs font-medium opacity-80">
          {WIDGET_LABELS[widget.type]}
        </span>
        <span className="widget-no-drag flex gap-1">
          <button
            type="button"
            className={iconButtonClass}
            title={t("builder.edit")}
            onClick={() => setEditing(true)}
          >
            ✎
          </button>
          <button
            type="button"
            className={iconButtonClass}
            title={t("builder.delete")}
            onClick={() => {
              if (window.confirm(t("builder.confirmDelete"))) onDelete(widget.id);
            }}
          >
            ✕
          </button>
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-2">
        <WidgetView type={widget.type} config={widget.config} />
      </div>

      {editing && (
        <WidgetEditor
          widget={widget}
          connections={connections}
          onClose={() => setEditing(false)}
          onSaved={(updated) => {
            onUpdate(updated);
            setEditing(false);
          }}
        />
      )}
    </div>
  );
}
