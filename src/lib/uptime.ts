/**
 * HomeHub — чистые хелперы виджета «Аптайм» (без серверных импортов).
 */

export interface UptimeItem {
  url: string;
  label?: string;
}

export interface UptimeSample {
  ok: boolean;
  /** Момент проверки, epoch ms. */
  at: number;
}

export interface UptimeHistoryItem {
  url: string;
  label?: string;
  /** Доступность, % (по всей сохранённой истории). */
  percent: number;
  total: number;
  up: number;
  samples: UptimeSample[];
}

/**
 * Читает список адресов из конфига. Поддерживает и старый формат одного
 * адреса (`{ url, label }`) — он превращается в один элемент списка.
 */
export function parseUptimeItems(config: Record<string, unknown>): UptimeItem[] {
  const raw = Array.isArray(config.items) ? config.items : [];
  const items = raw
    .map((entry) => {
      const item = (entry ?? {}) as { url?: unknown; label?: unknown };
      return {
        url: typeof item.url === "string" ? item.url.trim() : "",
        label: typeof item.label === "string" && item.label.trim() ? item.label.trim() : undefined,
      };
    })
    .filter((item) => item.url.length > 0);
  if (items.length === 0 && typeof config.url === "string" && config.url.trim()) {
    items.push({
      url: config.url.trim(),
      label:
        typeof config.label === "string" && config.label.trim() ? config.label.trim() : undefined,
    });
  }
  return items;
}

/** Доступность в процентах (одна цифра после запятой). Без данных — 100%. */
export function uptimePercent(total: number, up: number): number {
  if (total <= 0) return 100;
  return Math.round((up / total) * 1000) / 10;
}
