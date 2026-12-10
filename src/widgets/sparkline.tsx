"use client";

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
  points: number[];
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
  const hasData = points.length > 1;
  let linePath = "";
  let areaPath = "";
  if (hasData) {
    const min = Math.min(...points);
    const max = Math.max(...points);
    const lo = max === min ? min - (Math.abs(min) || 1) : min;
    const hi = max === min ? max + (Math.abs(max) || 1) : max;
    const toX = (index: number) => (index / (points.length - 1)) * width;
    const toY = (point: number) => height - ((point - lo) / (hi - lo)) * height;
    linePath = points
      .map(
        (point, index) =>
          `${index === 0 ? "M" : "L"}${toX(index).toFixed(1)},${toY(point).toFixed(1)}`,
      )
      .join(" ");
    areaPath = `${linePath} L${width},${height} L0,${height} Z`;
  }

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
