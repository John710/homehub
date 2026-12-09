/**
 * Возвращает безопасный внутренний путь из query-параметра `next`.
 * Отсекает абсолютные URL и схемо-относительные `//host`, чтобы
 * редирект после входа не уводил на чужой сайт (open-redirect).
 */
export function safeNextPath(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (!value.startsWith("/") || value.startsWith("//")) return undefined;
  return value;
}
