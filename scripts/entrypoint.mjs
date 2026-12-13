/**
 * Container entrypoint.
 *
 * Guarantees the panel starts "out of the box" after a git clone:
 *  - if AUTH_SECRET / APP_ENCRYPTION_KEY are not set, generates and
 *    stores them in the data directory (they survive restarts, ./data is in a volume);
 *  - applies migrations;
 *  - starts the server.
 *
 * Run: node scripts/entrypoint.mjs
 */
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parsePositiveInteger } from "../src/lib/env-parsers.mjs";

// Validate before generating secrets, migrating a database or starting Next's standalone server.
process.env.PORT = String(parsePositiveInteger(process.env.PORT, 3000, "PORT", 65535));

const databaseUrl = process.env.DATABASE_URL ?? "file:./data/homehub.db";
const isSqlite = !/^(postgres|postgresql|mysql):\/\//.test(databaseUrl);

function resolveDbFile(url) {
  const file = url.replace(/^file:/, "");
  return path.isAbsolute(file) ? file : path.resolve(process.cwd(), file);
}

// The generated secrets live in the data directory whatever the database is: for
// sqlite it is the database file's folder, for pg/mysql DATA_DIR or ./data.
const dataDir = process.env.DATA_DIR
  ? path.resolve(process.cwd(), process.env.DATA_DIR)
  : isSqlite
    ? path.dirname(resolveDbFile(databaseUrl))
    : path.resolve(process.cwd(), "data");
fs.mkdirSync(dataDir, { recursive: true });

function ensureSecret(name, fileName) {
  const existing = process.env[name]?.trim();
  if (existing) return;
  const secretFile = path.join(dataDir, fileName);
  if (fs.existsSync(secretFile)) {
    process.env[name] = fs.readFileSync(secretFile, "utf8").trim();
    console.log(`[entrypoint] ${name} read from ${secretFile}`);
    return;
  }
  const value = randomBytes(32).toString("base64");
  fs.writeFileSync(secretFile, value, { mode: 0o600 });
  process.env[name] = value;
  console.log(`[entrypoint] ${name} generated and saved to ${secretFile}`);
}

ensureSecret("AUTH_SECRET", ".auth-secret");
ensureSecret("APP_ENCRYPTION_KEY", ".encryption-key");

const migrate = spawnSync(process.execPath, [path.join(import.meta.dirname, "migrate.mjs")], {
  stdio: "inherit",
});
if (migrate.status !== 0) {
  process.exit(migrate.status ?? 1);
}

const server = spawn(process.execPath, [path.join(process.cwd(), "server.js")], {
  stdio: "inherit",
  env: process.env,
});
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => server.kill(signal));
}
server.on("error", () => {
  console.error("[entrypoint] server could not start");
  process.exit(1);
});
server.on("exit", (code, signal) => process.exit(code ?? (signal === "SIGTERM" ? 143 : 1)));
