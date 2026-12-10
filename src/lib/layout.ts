/** A widget's layout rectangle in the grid. */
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
 * Height of a link widget in list mode (in grid rows) by the number of links,
 * so the list does not scroll and the widget grows downward.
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
 * Height of a link widget in cards mode (in grid rows): how many rows of cards
 * fit at the widget's given width. The wider the widget, the more columns and fewer rows.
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
 * The first free cell for a w×h widget: we go top to bottom and left to right,
 * so a new widget lands to the right of existing ones, and if there is no room on the right, below,
 * and never overlaps one already placed.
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
