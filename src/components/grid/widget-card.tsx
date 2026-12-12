"use client";

import { Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useConfirm } from "@/components/providers/confirm-provider";
import { Tooltip } from "@/components/tooltip";
import type { WidgetData } from "@/lib/widgets";
import { WidgetView } from "@/widgets/registry";
import type { ConnectionOption } from "./grid-board";
import { WidgetEditor } from "./widget-editor";

const actionButtonClass =
  "btn btn-circle btn-xs border-base-300 bg-base-100/90 shadow-sm backdrop-blur-sm";

/**
 * Widget card. There is no permanent header: in edit mode, on hover, the widget name
 * appears at the top (you can drag by it) along with edit/delete buttons.
 */
export function WidgetCard({
  widget,
  connections,
  editing,
  onUpdate,
  onDelete,
  onDuplicate,
}: {
  widget: WidgetData;
  connections: ConnectionOption[];
  editing: boolean;
  onUpdate: (widget: WidgetData) => void;
  onDelete: (id: string) => void;
  onDuplicate?: (widget: WidgetData) => void;
}) {
  const t = useTranslations();
  const confirm = useConfirm();
  const [openEditor, setOpenEditor] = useState(false);

  async function remove() {
    if (!(await confirm({ description: t("builder.confirmDelete"), danger: true }))) return;
    onDelete(widget.id);
  }

  return (
    <div className="group relative h-full">
      {/* The widget card is unchanged in both modes. */}
      <div className="card h-full overflow-hidden border border-base-300 bg-base-100">
        <div className="min-h-0 flex-1 overflow-auto p-1">
          <WidgetView
            type={widget.type}
            config={widget.config}
            id={widget.id}
            connections={connections}
            onConfigChange={(config) => onUpdate({ ...widget, config })}
          />
        </div>
      </div>

      {editing && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-1 opacity-0 transition-opacity focus-within:pointer-events-auto focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100">
          <span className="widget-handle cursor-grab truncate rounded bg-base-100/90 px-2 py-0.5 font-medium text-xs shadow-sm backdrop-blur-sm">
            {t(`widgetType.${widget.type}`)}
          </span>
          <span className="widget-no-drag flex shrink-0 gap-1">
            <Tooltip label={t("builder.edit")}>
              <button
                type="button"
                className={actionButtonClass}
                onClick={() => setOpenEditor(true)}
              >
                ✎
              </button>
            </Tooltip>
            {onDuplicate && (
              <Tooltip label={t("builder.duplicate")}>
                <button
                  type="button"
                  aria-label={t("builder.duplicate")}
                  className={actionButtonClass}
                  onClick={() => onDuplicate(widget)}
                >
                  <Copy className="size-3.5" />
                </button>
              </Tooltip>
            )}
            <Tooltip label={t("builder.delete")}>
              <button
                type="button"
                className={`${actionButtonClass} text-error`}
                onClick={() => void remove()}
              >
                ✕
              </button>
            </Tooltip>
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
