/**
 * HomeHub — определение языка запроса.
 *
 * Proxy (Next.js 16 так называет прежний middleware) работает с языком: cookie,
 * затем Accept-Language, и переписывает путь на внутренний сегмент [locale].
 * Русский — без префикса, английский живёт на /en. Проверка сессии — в layout
 * группы (app), а не здесь.
 */

import createMiddleware from "next-intl/middleware";
import { routing } from "@/i18n/routing";

export default createMiddleware(routing);

export const config = {
  /**
   * Не трогаем:
   *   /api/...   — вход (better-auth) и прокси,
   *   /_next/... — сборка Next.js,
   *   имена с точкой — favicon, robots.txt, manifest.
   */
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
