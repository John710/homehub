/**
 * HomeHub — the loading skeleton of a widget: muted pulsing blocks in place of the data that
 * is on its way, instead of a "Loading…" line. Purely decorative (aria-hidden).
 */
export function WidgetSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="flex h-full flex-col gap-2 p-2" aria-hidden="true">
      <div className="h-3 w-24 animate-pulse rounded-full bg-base-300/70" />
      {Array.from({ length: rows }).map((_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows, never reordered
        <div key={index} className="h-9 animate-pulse rounded-box bg-base-200" />
      ))}
    </div>
  );
}
