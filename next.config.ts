import { readdirSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

/**
 * Языки — это файлы переводов: messages/<код>.json = один язык. Список читается
 * здесь, на сборке, и передаётся приложению как HOMEHUB_LOCALES, так что новый
 * файл — новый язык без правок кода. Русский — базовый: на него откатываются
 * остальные языки для непереведённых ключей, поэтому он обязан быть всегда.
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
  // better-sqlite3 — нативный модуль, не должен бандлиться в server bundle.
  serverExternalPackages: ["better-sqlite3"],
  env: {
    HOMEHUB_LOCALES: JSON.stringify(localesFromMessages()),
  },
  // Браузеры по умолчанию просят /favicon.ico; отдаём нашу SVG-иконку.
  async redirects() {
    return [{ source: "/favicon.ico", destination: "/icon.svg", permanent: true }];
  },
};

export default withNextIntl(nextConfig);
