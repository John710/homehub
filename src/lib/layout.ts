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
  const LINK_ROW_PX = 32;
  const PADDING_PX = 16;
  const CELL_PX = 90;
  const MARGIN_PX = 8;
  const content = Math.max(1, count) * LINK_ROW_PX + PADDING_PX;
  return Math.max(1, Math.ceil((content + MARGIN_PX) / (CELL_PX + MARGIN_PX)));
}

/**
 * Высота виджета-ссылки в режиме карточек (в строках сетки): сколько рядов карточек
 * поместится при данной ширине виджета. Чем шире виджет — тем больше колонок и меньше рядов.
 */
export function cardsHeight(count: number, itemWidthPx: number): number {
  const CARD_MIN_PX = 72;
  const CARD_GAP_PX = 4;
  const CARD_PX = 80;
  const PADDING_PX = 16;
  const CELL_PX = 90;
  const MARGIN_PX = 8;
  const cols = Math.max(1, Math.floor((itemWidthPx + CARD_GAP_PX) / (CARD_MIN_PX + CARD_GAP_PX)));
  const rows = Math.max(1, Math.ceil(Math.max(1, count) / cols));
  const content = rows * CARD_PX + PADDING_PX;
  return Math.max(2, Math.ceil((content + MARGIN_PX) / (CELL_PX + MARGIN_PX)));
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
