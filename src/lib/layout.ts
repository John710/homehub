/** Прямоугольник раскладки виджета в сетке. */
export interface LayoutRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const COLUMNS = 12;

function fits(
  existing: readonly LayoutRect[],
  x: number,
  y: number,
  w: number,
  h: number,
): boolean {
  return !existing.some((r) => x < r.x + r.w && r.x < x + w && y < r.y + r.h && r.y < y + h);
}

/**
 * Первая свободная ячейка для виджета w×h: идём сверху вниз и слева направо,
 * поэтому новый виджет встаёт справа от существующих, а если места справа нет — снизу,
 * и никогда не накладывается на уже стоящий.
 */
export function findFreeSlot(
  existing: readonly LayoutRect[],
  w: number,
  h: number,
  columns = COLUMNS,
): LayoutRect {
  const width = Math.max(1, Math.min(w, columns));
  const maxY = existing.reduce((max, r) => Math.max(max, r.y + r.h), 0);
  for (let y = 0; y <= maxY; y++) {
    for (let x = 0; x + width <= columns; x++) {
      if (fits(existing, x, y, width, h)) return { x, y, w: width, h };
    }
  }
  return { x: 0, y: maxY, w: width, h };
}
