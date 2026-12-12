/** Shape-preserving cubic interpolation: smooth measured points without inventing peaks. */
export function smoothChartPath(points: Array<{ x: number; y: number }>): string {
  if (!points.length) return "";
  if (
    points.some(
      (point, index) =>
        !Number.isFinite(point.x) ||
        !Number.isFinite(point.y) ||
        (index > 0 && point.x <= points[index - 1].x),
    )
  )
    return "";
  const command = (point: { x: number; y: number }) =>
    `${point.x.toFixed(3)},${point.y.toFixed(3)}`;
  let path = `M${command(points[0])}`;
  if (points.length < 3)
    return (
      path +
      points
        .slice(1)
        .map((point) => ` L${command(point)}`)
        .join("")
    );
  const gaps = points.slice(1).map((point, index) => point.x - points[index].x);
  const slopes = points.slice(1).map((point, index) => (point.y - points[index].y) / gaps[index]);
  const tangents = points.map((_, index) => {
    if (index === 0) return slopes[0];
    if (index === points.length - 1) return slopes.at(-1) ?? 0;
    const left = slopes[index - 1];
    const right = slopes[index];
    if (left * right <= 0) return 0;
    const a = 2 * gaps[index] + gaps[index - 1];
    const b = gaps[index] + 2 * gaps[index - 1];
    return (a + b) / (a / left + b / right);
  });
  for (let index = 1; index < points.length; index++) {
    const left = points[index - 1];
    const right = points[index];
    const third = gaps[index - 1] / 3;
    path += ` C${command({ x: left.x + third, y: left.y + tangents[index - 1] * third })} ${command({ x: right.x - third, y: right.y - tangents[index] * third })} ${command(right)}`;
  }
  return path;
}
