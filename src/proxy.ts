import { getSessionCookie } from "better-auth/cookies";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

/**
 * Next.js 16 `proxy` (ранее `middleware`). Оптимистичная защита маршрутов:
 * проверяем только наличие cookie сессии — без обращения к БД, поэтому здесь
 * нет импорта better-sqlite3. Полная проверка сессии — в layout группы (app)
 * через auth.api.getSession.
 */
const AUTH_PAGES = new Set(["/login", "/register"]);

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const sessionCookie = getSessionCookie(request);
  const isAuthPage = AUTH_PAGES.has(pathname);

  // Уже вошёл — не показываем страницы логина/регистрации.
  if (sessionCookie && isAuthPage) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  // Не вошёл — уводим на вход, запомнив целевой путь.
  if (!sessionCookie && !isAuthPage) {
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    // Все маршруты, кроме API, служебных файлов Next и статики.
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
