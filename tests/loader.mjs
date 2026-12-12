/**
 * HomeHub — makes `@/...` equal to `src/...` for unit tests.
 *
 * The app is compiled by Next.js, which reads the alias from tsconfig.json. A unit test
 * runs under plain Node, which does not do that, so the same prefix
 * is resolved here: the hook is registered when the runner starts
 * (`node --import ./tests/loader.mjs --test tests/`).
 */

import { existsSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Environment variables for tests: lib/env.ts reads them on import.
process.env.BASE_URL ??= "http://localhost:3000";
process.env.AUTH_SECRET ??= "test-secret-0123456789abcdef0123456789";
process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
process.env.DATABASE_URL ??= "file:./data/test.db";
process.env.ALLOW_PRIVATE_NETWORKS ??= "false";
process.env.ALLOWED_HOSTS ??= "192.168.50.0/24,fd00::/8";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

registerHooks({
  resolve(specifier, context, nextResolve) {
    let base;
    if (specifier.startsWith("@/")) {
      base = path.join(root, "src", specifier.slice(2));
    } else if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
      base = fileURLToPath(new URL(specifier, context.parentURL));
    } else {
      return nextResolve(specifier, context);
    }
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]) {
      // A directory candidate (`@/db` itself) must not win over `index.ts` inside it.
      if (existsSync(candidate) && statSync(candidate).isFile()) {
        return {
          url: pathToFileURL(candidate).href,
          importAttributes: candidate.endsWith(".json")
            ? { type: "json" }
            : context.importAttributes,
          shortCircuit: true,
        };
      }
    }
    return nextResolve(specifier, context);
  },
});
