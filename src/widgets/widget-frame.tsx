"use client";

/** The layout and shared states of widgets with a caption and fetched data. */
import type { ReactNode } from "react";
import { WidgetCaption, WidgetFreshness } from "@/widgets/widget-caption";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

type FrameState = "no-connection" | "loading" | "error" | "empty" | "ready";

export function WidgetFrame({
  icon,
  title,
  showTitle,
  onRefresh,
  state,
  errorText,
  emptyText,
  noConnectionText,
  children,
}: {
  icon: ReactNode;
  title: string;
  showTitle: boolean;
  onRefresh: () => Promise<void> | void;
  state: FrameState;
  errorText?: string | null;
  emptyText?: string;
  noConnectionText: string;
  children?: ReactNode;
}) {
  const hasContent = state === "ready";
  const message = state === "error" ? errorText : state === "empty" ? emptyText : noConnectionText;
  return (
    <div className="flex h-full min-h-0 flex-col gap-1">
      <WidgetCaption icon={icon} title={title} showTitle={showTitle} onRefresh={onRefresh} />
      {hasContent ? (
        <>
          <WidgetFreshness stale={Boolean(errorText)} />
          {errorText && (
            <p role="alert" className="sr-only">
              {errorText}
            </p>
          )}
          {children}
        </>
      ) : state === "loading" ? (
        <WidgetSkeleton rows={4} />
      ) : (
        <p
          role={state === "error" ? "alert" : undefined}
          className="m-auto px-2 text-center text-base-content/60 text-sm"
        >
          {message}
        </p>
      )}
    </div>
  );
}

export function UsageBar({ percent, compact = false }: { percent: number; compact?: boolean }) {
  const tone = percent >= 90 ? "bg-error" : percent >= 70 ? "bg-warning" : "bg-success";
  return (
    <span
      className={`block h-1 overflow-hidden rounded-full bg-base-300 ${compact ? "w-8" : "mt-1 w-full"}`}
      aria-hidden
    >
      <span
        className={`block h-full ${tone}`}
        style={{ width: `${Math.max(0, Math.min(100, percent))}%` }}
      />
    </span>
  );
}
