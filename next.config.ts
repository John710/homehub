import { readdirSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { suiteSecurityHeaders } from "./src/lib/security-headers.mjs";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

/**
 * Languages are translation files: messages/<code>.json = one language. The list is read
 * here at build time and passed to the app as HOMEHUB_LOCALES, so a new
 * file is a new language with no code changes. Russian is the base: the
 * other languages fall back to it for untranslated keys, so it must always exist.
 */
function localesFromMessages(): string[] {
  const codes = readdirSync(path.join(process.cwd(), "messages"))
    .filter((file) => file.endsWith(".json"))
    .map((file) => file.slice(0, -".json".length))
    .filter((code) => /^[a-z]{2}(-[A-Za-z0-9]{2,8})?$/.test(code))
    .sort();
  if (!codes.includes("ru")) {
    throw new Error("messages/ru.json отсутствует: русский — базовый язык");
  }
  return codes;
}

const nextConfig: NextConfig = {
  // Standalone output: the runtime image ships only the traced server bundle
  // (like Familee), not the whole source tree and dev dependencies.
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [{ source: "/(.*)", headers: suiteSecurityHeaders() }];
  },
  // better-sqlite3 is a native module and must not be bundled into the server bundle.
  serverExternalPackages: ["better-sqlite3"],
  env: {
    HOMEHUB_LOCALES: JSON.stringify(localesFromMessages()),
  },
  // Browsers request /favicon.ico by default; we serve our SVG icon.
  async redirects() {
    return [{ source: "/favicon.ico", destination: "/icon.svg", permanent: true }];
  },
};

export default withNextIntl(nextConfig);
