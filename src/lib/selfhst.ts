/**
 * HomeHub — иконки из коллекции selfh.st/icons.
 *
 * Здесь только чистые хелперы (без серверных импортов), поэтому модуль можно
 * использовать и в клиентских компонентах. Загрузка и поиск индекса — в роуте
 * `/api/icons` (серверная часть).
 */

/** Форматы, которые отдаёт коллекция. */
export type IconFormat = "svg" | "png" | "webp";
/** Вариант цвета: обычный, для светлой темы, для тёмной темы. */
export type IconVariant = "default" | "light" | "dark";

/** Базовый URL коллекции через jsDelivr. */
export const SELFHST_BASE = "https://cdn.jsdelivr.net/gh/selfhst/icons@main";
/** Индекс коллекции (метаданные всех иконок). */
export const SELFHST_INDEX_URL = `${SELFHST_BASE}/index.json`;

/** Ссылка на конкретный файл иконки (формат + вариант). */
export function selfhstIconUrl(
  ref: string,
  format: IconFormat,
  variant: IconVariant = "default",
): string {
  const suffix = variant === "default" ? "" : `-${variant}`;
  return `${SELFHST_BASE}/${format}/${ref}${suffix}.${format}`;
}

/**
 * Пытается угадать slug иконки по имени Docker-образа.
 *
 * «linuxserver/nextcloud:latest» → «nextcloud»,
 * «ghcr.io/immich-app/immich» → «immich», «redis:7-alpine» → «redis».
 */
export function guessIconRef(image: string): string | undefined {
  if (!image) return undefined;
  let value = image.trim().toLowerCase();
  // Отбрасываем digest, затем тег.
  value = value.split("@")[0];
  const lastSlash = value.lastIndexOf("/");
  const colon = value.indexOf(":", lastSlash + 1);
  if (colon !== -1) value = value.slice(0, colon);
  // Отбрасываем хост реестра (если перед первым слэшем есть точка).
  const firstSlash = value.indexOf("/");
  if (firstSlash !== -1 && value.slice(0, firstSlash).includes(".")) {
    value = value.slice(firstSlash + 1);
  }
  // Последний сегмент пути — имя приложения.
  const segment = value.split("/").pop() ?? value;
  let ref = segment.replace(/[_.]/g, "-").replace(/[^a-z0-9-]/g, "");
  ref = ref.replace(/-+/g, "-").replace(/^-+|-+$/g, "");
  ref = ref.replace(/-docker$/, "");
  return ref || undefined;
}

/** Минимальные метаданные иконки из индекса selfh.st. */
export interface SelfhstIcon {
  name: string;
  ref: string;
  svg: boolean;
  light: boolean;
  dark: boolean;
  category: string;
  tags: string;
}

/** Поиск по индексу: пустой запрос — первые N иконок. */
export function searchIcons(icons: SelfhstIcon[], query: string, limit = 48): SelfhstIcon[] {
  const q = query.trim().toLowerCase();
  if (!q) return icons.slice(0, limit);
  const scored: Array<{ icon: SelfhstIcon; score: number }> = [];
  for (const icon of icons) {
    const ref = icon.ref;
    const name = icon.name.toLowerCase();
    const tags = icon.tags.toLowerCase();
    let score = -1;
    if (ref === q) score = 0;
    else if (ref.startsWith(q)) score = 1;
    else if (name.startsWith(q)) score = 2;
    else if (ref.includes(q)) score = 3;
    else if (name.includes(q)) score = 4;
    else if (tags.includes(q)) score = 5;
    if (score >= 0) scored.push({ icon, score });
  }
  scored.sort((a, b) => a.score - b.score || a.icon.name.localeCompare(b.icon.name));
  return scored.slice(0, limit).map((s) => s.icon);
}
