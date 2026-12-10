"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { useConfirm } from "@/components/providers/confirm-provider";
import type { WidgetData } from "@/lib/widgets";
import { WIDGET_LABELS, WidgetView } from "@/widgets/registry";
import type { ConnectionOption } from "./grid-board";
import { WidgetEditor } from "./widget-editor";

const iconButtonClass = "btn btn-ghost btn-xs";

/** Карточка виджета. Шапка с ручкой/кнопками видна только в режиме правки. */
export function WidgetCard({
  widget,
  connections,
  editing,
  onUpdate,
  onDelete,
}: {
  widget: WidgetData;
  connections: ConnectionOption[];
  editing: boolean;
  onUpdate: (widget: WidgetData) => void;
  onDelete: (id: string) => void;
}) {
  const t = useTranslations();
  const confirm = useConfirm();
  const [openEditor, setOpenEditor] = useState(false);

  async function remove() {
    if (!(await confirm({ description: t("builder.confirmDelete"), danger: true }))) return;
    onDelete(widget.id);
  }

  return (
    <div className="relative h-full">
      {/* Карточка виджета неизменна в обоих режимах; панель правки висит над ней. */}
      <div className="card h-full overflow-hidden border border-base-300 bg-base-100">
        <div className="min-h-0 flex-1 overflow-auto p-1">
          <WidgetView type={widget.type} config={widget.config} id={widget.id} />
        </div>
      </div>

      {editing && (
        <div className="widget-handle absolute inset-x-0 bottom-full z-20 mb-1 flex cursor-grab items-center justify-between gap-2 rounded-md border border-base-300 bg-base-100 px-2 py-1 shadow-sm">
          <span className="truncate text-base-content/60 text-xs font-medium">
            {WIDGET_LABELS[widget.type]}
          </span>
          <span className="widget-no-drag flex gap-1">
            <button
              type="button"
              className={iconButtonClass}
              title={t("builder.edit")}
              onClick={() => setOpenEditor(true)}
            >
              ✎
            </button>
            <button
              type="button"
              className={`${iconButtonClass} text-error`}
              title={t("builder.delete")}
              onClick={() => void remove()}
            >
              ✕
            </button>
          </span>
        </div>
      )}

      {editing && openEditor && (
        <WidgetEditor
          widget={widget}
          connections={connections}
          onClose={() => setOpenEditor(false)}
          onSaved={(updated) => {
            onUpdate(updated);
            setOpenEditor(false);
          }}
        />
      )}
    </div>
  );
}
