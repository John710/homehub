"use client";

/**
 * HomeHub — a sparkline for the charts mode.
 *
 * The scale is strictly by data: the maximum of the history is the top of the chart, the
 * minimum the bottom. `horizontal` lays the label/value block out to the left of the chart.
 */
export function Sparkline({
  points,
  label,
  value,
  sub,
  horizontal = false,
}: {
  points: number[];
  label: string;
  value: string;
  sub?: string;
  horizontal?: boolean;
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
      className={horizontal ? "h-8 w-full" : "h-6 w-full"}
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

  if (horizontal) {
    return (
      <div className="flex items-center gap-3 rounded-box border border-base-300 bg-base-200/50 px-3 py-1.5">
        <div className="flex w-20 shrink-0 flex-col">
          <span className="text-base-content/60 text-[10px] uppercase tracking-wide">{label}</span>
          <span className="font-medium text-xs tabular-nums">{value}</span>
          {sub && <span className="text-base-content/50 text-[10px]">{sub}</span>}
        </div>
        <div className="min-w-0 flex-1">{chart}</div>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-box border border-base-300 bg-base-200/50 px-2 py-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-base-content/60 text-[10px] uppercase tracking-wide">{label}</span>
        <span className="font-medium text-xs tabular-nums">{value}</span>
      </div>
      {chart}
      {sub && <span className="text-base-content/50 text-[10px]">{sub}</span>}
    </div>
  );
}
