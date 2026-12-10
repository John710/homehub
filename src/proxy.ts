/**
 * HomeHub — request language detection.
 *
 * The proxy (what Next.js 16 calls the former middleware) works with the language: cookie,
 * then Accept-Language, and rewrites the path to the internal [locale] segment.
 * Russian is without a prefix, English lives at /en. The session check is in the layout
 * of the (app) group, not here.
 */

import createMiddleware from "next-intl/middleware";
import { routing } from "@/i18n/routing";

export default createMiddleware(routing);

export const config = {
  /**
   * We do not touch:
   *   /api/...   — login (better-auth) and the proxy,
   *   /_next/... — the Next.js build,
   *   names with a dot — favicon, robots.txt, manifest.
   */
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
