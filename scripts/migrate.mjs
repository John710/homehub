/**
 * Runtime migrator: applies SQL migrations from the `drizzle/` directory
 * on container start — without drizzle-kit and without installed dev dependencies.
 *
 * Run: node scripts/migrate.mjs
 */
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

function resolveDbFile(databaseUrl) {
  const file = databaseUrl.replace(/^file:/, "");
  return path.isAbsolute(file) ? file : path.resolve(process.cwd(), file);
}

const dbFile = resolveDbFile(process.env.DATABASE_URL ?? "file:./data/homehub.db");
fs.mkdirSync(path.dirname(dbFile), { recursive: true });

const sqlite = new Database(dbFile);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");

const db = drizzle(sqlite);
migrate(db, {
  migrationsFolder: path.join(import.meta.dirname, "..", "drizzle"),
});

sqlite.close();
console.log("[migrate] applied. database:", dbFile);
