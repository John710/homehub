/**
 * HomeHub — делает `@/...` равным `src/...` для юнит-тестов.
 *
 * Приложение компилирует Next.js, который читает алиас из tsconfig.json. Юнит-тест
 * запускается обычным Node, который этого не делает, поэтому тот же префикс
 * разрешается здесь: хук регистрируется при запуске раннера
 * (`node --import ./tests/loader.mjs --test tests/`).
 */

import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Переменные окружения для тестов: lib/env.ts читает их при импорте.
process.env.BASE_URL ??= "http://localhost:3000";
process.env.AUTH_SECRET ??= "test-secret-0123456789abcdef0123456789";
process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
process.env.DATABASE_URL ??= "file:./data/test.db";
process.env.ALLOW_PRIVATE_NETWORKS ??= "false";
process.env.ALLOWED_HOSTS ??= "192.168.50.0/24,fd00::/8";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("@/")) return nextResolve(specifier, context);

    const base = path.join(root, "src", specifier.slice(2));
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]) {
      if (existsSync(candidate)) {
        return { url: pathToFileURL(candidate).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});
