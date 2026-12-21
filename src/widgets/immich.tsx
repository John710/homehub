"use client";

/**
 * HomeHub — the "Immich" widget: one photo at a time from an album or a person.
 *
 * The asset list comes from /api/immich (the API key stays server-side) and refreshes
 * every five minutes; the shown photo rotates on the configured interval (and on click).
 * Images stream through our own /api/immich/image route, so the browser needs no key.
 */

import { Image as ImageIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { useServiceData } from "@/lib/use-service-data";
import { WidgetCaption, WidgetFreshness } from "@/widgets/widget-caption";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

const IDS_REFRESH_MS = 5 * 60_000;

function randomIndex(except: number, length: number): number {
  if (length <= 1) return 0;
  let next = Math.floor(Math.random() * length);
  if (next === except) next = (next + 1) % length;
  return next;
}

export function ImmichWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const connectionId = typeof config.connectionId === "string" ? config.connectionId : "";
  const sourceKind = config.sourceKind === "person" ? "person" : "album";
  const sourceId = typeof config.sourceId === "string" ? config.sourceId : "";
  const rotateMinutes = typeof config.rotateMinutes === "number" ? config.rotateMinutes : 5;
  const title =
    typeof config.title === "string" && config.title ? config.title : t("widgetType.immich");
  const showTitle = config.showTitle !== false;

  const [current, setCurrent] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);
  const url =
    connectionId && sourceId
      ? `/api/immich?connectionId=${encodeURIComponent(connectionId)}&kind=assets&${sourceKind}Id=${encodeURIComponent(sourceId)}`
      : null;
  const { data, error, load } = useServiceData<{ assetIds?: string[] }>(url, IDS_REFRESH_MS);
  const assetIds = data ? (data.assetIds ?? []) : null;
  const assetIdsRef = useRef<string[]>([]);
  assetIdsRef.current = assetIds ?? [];
  const loadIds = async () => {
    setImgError(false);
    await load();
  };

  const rotate = useCallback(() => {
    setImgError(false);
    setCurrent((prev) => {
      const ids = assetIdsRef.current;
      return ids[randomIndex(ids.indexOf(prev ?? ""), ids.length)] ?? null;
    });
  }, []);

  useEffect(() => {
    if (rotateMinutes <= 0) return;
    const id = window.setInterval(() => {
      if (!document.hidden) rotate();
    }, rotateMinutes * 60_000);
    return () => window.clearInterval(id);
  }, [rotateMinutes, rotate]);

  const caption = (
    <WidgetCaption
      icon={<ImageIcon className="size-4" />}
      title={title}
      showTitle={showTitle}
      onRefresh={loadIds}
    />
  );

  if (!connectionId) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {t("immich.noConnection")}
        </p>
      </div>
    );
  }
  if (!sourceId) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {t("immich.noSource")}
        </p>
      </div>
    );
  }
  if (error && assetIds === null) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {error}
        </p>
      </div>
    );
  }
  if (assetIds === null) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <WidgetSkeleton rows={3} />
      </div>
    );
  }
  if (assetIds.length === 0) {
    return (
      <div className="flex h-full flex-col gap-1">
        {caption}
        <p className="flex flex-1 items-center justify-center px-2 text-center text-base-content/60 text-sm">
          {t("immich.empty")}
        </p>
      </div>
    );
  }

  const assetId = current && assetIds.includes(current) ? current : assetIds[0];
  return (
    <div className="flex h-full min-h-0 flex-col gap-1">
      {caption}
      <WidgetFreshness stale={Boolean(error)} />
      {imgError ? (
        <button
          type="button"
          onClick={() => setImgError(false)}
          className="flex flex-1 items-center justify-center px-2 text-center text-error text-sm"
        >
          {t("immich.imageError")}
        </button>
      ) : (
        <button
          type="button"
          className="widget-no-drag relative min-h-0 flex-1 cursor-pointer overflow-hidden rounded-field"
          onClick={rotate}
          aria-label={t("immich.next")}
        >
          {/* biome-ignore lint/performance/noImgElement: our own route serves the photo with the connection key */}
          <img
            key={assetId}
            src={`/api/immich/image?connectionId=${encodeURIComponent(connectionId)}&assetId=${encodeURIComponent(assetId)}`}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            draggable={false}
            onError={() => setImgError(true)}
            onLoad={() => setImgError(false)}
          />
        </button>
      )}
    </div>
  );
}
