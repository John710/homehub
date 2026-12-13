"use client";

/**
 * HomeHub — an image gallery with a viewer, used wherever an icon is chosen or managed.
 *
 * The grid shows the uploaded icons; a click opens the viewer over the page, which turns between
 * them (arrows, a swipe, Escape) and offers the actions the caller passed: select one, or delete
 * one that nothing uses. Ported from the Familee gallery (components/media/gallery-grid.tsx).
 */

import { ChevronLeft, ChevronRight, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Tooltip } from "@/components/tooltip";
import { useBodyScrollLock, useEscapeLayer, useFocusTrap } from "@/lib/focus-trap";
import { OverlayLayerContext, UI_LAYERS, useOverlayLayer } from "@/lib/ui-layers";

export interface GalleryItem {
  id: string;
  url: string;
  /** Shown under the tile and in the viewer. */
  label?: string;
  /** A short line under the label (for example the file size). */
  meta?: string;
  /** Marked in the grid and in the viewer; deleting it is refused. */
  inUse?: boolean;
  /** Where it is used, shown as a hint. */
  usedBy?: string[];
}

/** A horizontal swipe of this many pixels turns the page of the viewer. */
const SWIPE_PIXELS = 50;

export function Gallery({
  items,
  selectedId,
  onSelect,
  onDelete,
  emptyLabel,
}: {
  items: GalleryItem[];
  selectedId?: string;
  onSelect?: (item: GalleryItem) => void;
  onDelete?: (item: GalleryItem) => void;
  emptyLabel?: string;
}) {
  const t = useTranslations();
  const [viewing, setViewing] = useState<number | null>(null);

  if (items.length === 0) {
    return <p className="text-base-content/60 text-xs">{emptyLabel ?? t("gallery.empty")}</p>;
  }

  const current = viewing === null ? null : items[viewing];

  return (
    <>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
        {items.map((item, index) => (
          <li key={item.id} className="group relative flex min-w-0 flex-col gap-1">
            <button
              type="button"
              onClick={() => setViewing(index)}
              className={`relative block aspect-square w-full overflow-hidden rounded-box border bg-base-200 transition ${
                item.id === selectedId
                  ? "border-primary ring-2 ring-primary"
                  : "border-base-300 hover:border-primary/60"
              }`}
            >
              {/* biome-ignore lint/performance/noImgElement: our own route serves the image */}
              <img src={item.url} alt="" loading="lazy" className="size-full object-contain p-1" />
            </button>
            {item.inUse && (
              <Tooltip
                label={`${t("gallery.inUse")}${item.usedBy?.length ? `: ${item.usedBy.join(", ")}` : ""}`}
                className="absolute top-1 left-1"
              >
                <span className="badge badge-warning badge-xs" />
              </Tooltip>
            )}
            {onDelete && (
              <Tooltip
                label={item.inUse ? t("gallery.inUseError") : t("common.delete")}
                className="pointer-events-none absolute top-1 right-1 opacity-0 transition-opacity focus-within:pointer-events-auto focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100"
              >
                <button
                  type="button"
                  className="btn btn-circle btn-xs border-base-300 bg-base-100/90 text-error shadow-sm backdrop-blur-sm"
                  disabled={item.inUse}
                  onClick={() => onDelete(item)}
                >
                  ✕
                </button>
              </Tooltip>
            )}
            {item.label && (
              <span className="truncate text-base-content/60 text-[10px]">{item.label}</span>
            )}
          </li>
        ))}
      </ul>

      {current && viewing !== null && (
        <Viewer
          items={items}
          index={viewing}
          onIndex={setViewing}
          onClose={() => setViewing(null)}
          onSelect={onSelect}
          onDelete={onDelete}
        />
      )}
    </>
  );
}

function Viewer({
  items,
  index,
  onIndex,
  onClose,
  onSelect,
  onDelete,
}: {
  items: GalleryItem[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
  onSelect?: (item: GalleryItem) => void;
  onDelete?: (item: GalleryItem) => void;
}) {
  const t = useTranslations();
  const boxRef = useRef<HTMLDivElement>(null);
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const total = items.length;
  const current = items[index];

  // The viewer is mounted only while it is open, so the keyboard stays inside it the whole time.
  const scope = useOverlayLayer(true, UI_LAYERS.dialog);
  useFocusTrap(boxRef, true, scope.level, scope);
  useBodyScrollLock(true);
  useEscapeLayer(true, onClose, scope.level, scope);

  const previous = () => onIndex((index - 1 + total) % total);
  const next = () => onIndex((index + 1) % total);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") onIndex((index - 1 + total) % total);
      if (event.key === "ArrowRight") onIndex((index + 1) % total);
    };
    window.addEventListener("keydown", onKey);
    // The page behind does not scroll while the viewer is open.
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [index, total, onIndex]);

  if (!current || typeof document === "undefined") return null;

  return createPortal(
    <OverlayLayerContext.Provider value={scope}>
      <div
        style={{ zIndex: scope.level }}
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-label={t("gallery.title")}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
        onTouchStart={(event) => setTouchStart(event.touches[0]?.clientX ?? null)}
        onTouchEnd={(event) => {
          const end = event.changedTouches[0]?.clientX;
          if (touchStart === null || end === undefined) return;
          const delta = end - touchStart;
          if (delta > SWIPE_PIXELS) previous();
          if (delta < -SWIPE_PIXELS) next();
          setTouchStart(null);
        }}
      >
        {/* The dark background is a button, so a click on it closes the viewer from the keyboard too. */}
        <button
          type="button"
          tabIndex={-1}
          aria-label={t("common.close")}
          className="absolute inset-0 cursor-default"
          onClick={onClose}
        />
        <div className="relative flex max-h-full max-w-full flex-col items-center gap-3">
          {/* biome-ignore lint/performance/noImgElement: our own route serves the image */}
          <img
            key={current.id}
            src={current.url}
            alt={current.label ?? ""}
            className="rounded-box max-h-[70dvh] max-w-[80vw] bg-white/5 object-contain p-3"
          />
          <div className="flex flex-col items-center gap-1 text-sm text-white/90">
            <span>{t("gallery.counter", { current: index + 1, total })}</span>
            {current.label && <p className="text-white/80">{current.label}</p>}
            {current.meta && <p className="text-xs text-white/60">{current.meta}</p>}
            {current.inUse && (
              <p className="text-warning text-xs">
                {t("gallery.inUse")}
                {current.usedBy?.length ? `: ${current.usedBy.join(", ")}` : ""}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {onSelect && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  onSelect(current);
                  onClose();
                }}
              >
                {t("common.select")}
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                className="btn btn-sm btn-ghost text-error"
                disabled={current.inUse}
                onClick={() => onDelete(current)}
              >
                <Trash2 className="size-4" />
                {t("common.delete")}
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          className="btn btn-circle btn-ghost absolute top-4 right-4 text-white"
          aria-label={t("common.close")}
          onClick={onClose}
        >
          <X className="size-6" />
        </button>
        {total > 1 && (
          <>
            <button
              type="button"
              className="btn btn-circle btn-ghost absolute top-1/2 left-3 -translate-y-1/2 text-white"
              aria-label={t("common.previous")}
              onClick={previous}
            >
              <ChevronLeft className="size-8" />
            </button>
            <button
              type="button"
              className="btn btn-circle btn-ghost absolute top-1/2 right-3 -translate-y-1/2 text-white"
              aria-label={t("common.next")}
              onClick={next}
            >
              <ChevronRight className="size-8" />
            </button>
          </>
        )}
      </div>
    </OverlayLayerContext.Provider>,
    document.body,
  );
}
