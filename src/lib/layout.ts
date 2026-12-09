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
 * Высота виджета-ссылки в режиме списка (в строках сетки) по числу ссылок,
 * чтобы список не прокручивался, а виджет рос вниз.
 */
export function linkListHeight(count: number): number {
  const LINK_ROW_PX = 36;
  const PADDING_PX = 24;
  const CELL_PX = 90;
  const MARGIN_PX = 8;
  const content = Math.max(1, count) * LINK_ROW_PX + PADDING_PX;
  return Math.max(1, Math.ceil((content + MARGIN_PX) / (CELL_PX + MARGIN_PX)));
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
