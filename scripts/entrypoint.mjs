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

const databaseUrl = process.env.DATABASE_URL ?? "file:./data/homehub.db";
const dbFileRaw = databaseUrl.replace(/^file:/, "");
const dbFile = path.isAbsolute(dbFileRaw) ? dbFileRaw : path.resolve(process.cwd(), dbFileRaw);
const dataDir = path.dirname(dbFile);
fs.mkdirSync(dataDir, { recursive: true });

function ensureSecret(name, fileName) {
  const existing = process.env[name]?.trim();
  if (existing) return;
  const secretFile = path.join(dataDir, fileName);
  if (fs.existsSync(secretFile)) {
    process.env[name] = fs.readFileSync(secretFile, "utf8").trim();
    console.log(`[entrypoint] ${name} прочитан из ${secretFile}`);
    return;
  }
  const value = randomBytes(32).toString("base64");
  fs.writeFileSync(secretFile, value, { mode: 0o600 });
  process.env[name] = value;
  console.log(`[entrypoint] ${name} сгенерирован и сохранён в ${secretFile}`);
}

ensureSecret("AUTH_SECRET", ".auth-secret");
ensureSecret("APP_ENCRYPTION_KEY", ".encryption-key");

const migrate = spawnSync(process.execPath, [path.join(import.meta.dirname, "migrate.mjs")], {
  stdio: "inherit",
});
if (migrate.status !== 0) {
  process.exit(migrate.status ?? 1);
}

const server = spawn("npm", ["start"], { stdio: "inherit", env: process.env });
server.on("exit", (code) => process.exit(code ?? 0));
