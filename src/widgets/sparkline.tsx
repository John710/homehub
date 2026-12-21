"use client";

import { chartArea, projectChartSeries } from "@/lib/chart-path";

/**
 * HomeHub — a sparkline for the charts mode.
 *
 * The scale is strictly by data: the maximum of the history is the top of the chart, the
 * minimum the bottom. The caption sits on top of the chart card; in `overlay` mode the value
 * is drawn across the whole card instead, on top of the chart, which is what a single
 * reading of a sensor asks for.
 */
export function Sparkline({
  points,
  label,
  value,
  sub,
  overlay = false,
  svgClassName = "block h-4 w-full",
}: {
  points: Array<number | null>;
  label: string;
  value: string;
  sub?: string;
  /** The value fills the card and lies over the chart (a "one entity" sensor card). */
  overlay?: boolean;
  /** The height of the chart; a "one entity" card draws it taller. */
  svgClassName?: string;
}) {
  const width = 100;
  const height = 30;
  const { segments } = projectChartSeries(points, width, height);
  const lines = segments.map((segment) => {
    const path = segment
      .map(
        (point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`,
      )
      .join(" ");
    return { path, area: chartArea(path, segment, height) };
  });
  const hasData = lines.length > 0;
  const linePath = lines.map((line) => line.path).join(" ");
  const areaPath = lines.map((line) => line.area).join(" ");

  const chart = (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={svgClassName}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {hasData ? (
        <>
          <path d={areaPath} className="fill-primary/10" stroke="none" />
          <path
            d={linePath}
            className="stroke-primary"
            fill="none"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
        </>
      ) : (
        <line
          x1="0"
          y1={height - 2}
          x2={width}
          y2={height - 2}
          className="stroke-base-content/20"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );

  if (overlay) {
    return (
      <div className="relative h-full min-h-0 w-full overflow-hidden rounded-box border border-base-300 bg-base-200/50">
        <div className="absolute inset-0">{chart}</div>
        {/* The halo of the card colour keeps the number readable where the line crosses it. */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-0.5 px-1">
          <span className="font-semibold text-3xl tabular-nums [text-shadow:0_0_6px_var(--color-base-100)]">
            {value}
          </span>
          {(sub || label) && (
            <span className="text-base-content/70 text-xs uppercase tracking-wide [text-shadow:0_0_6px_var(--color-base-100)]">
              {sub || label}
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-box border border-base-300 bg-base-200/50">
      <div className="flex min-w-0 items-baseline gap-1.5 px-2 pt-1 pb-0.5">
        <span className="text-base-content/60 text-[10px] uppercase tracking-wide">{label}</span>
        <span className="ml-auto font-medium text-xs tabular-nums">{value}</span>
        {sub && <span className="text-base-content/50 text-[10px] tabular-nums">{sub}</span>}
      </div>
      <div className="min-w-0">{chart}</div>
    </div>
  );
}
