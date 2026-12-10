import fs from "node:fs";
import path from "node:path";

/** Data directory (next to SQLite), as in src/db/index.ts. */
export function dataDir(): string {
  const file = (process.env.DATABASE_URL ?? "file:./data/homehub.db").replace(/^file:/, "");
  const abs = path.isAbsolute(file) ? file : path.resolve(process.cwd(), file);
  return path.dirname(abs);
}

/** Avatars directory; created on access. */
export function avatarsDir(): string {
  const dir = path.join(dataDir(), "uploads", "avatars");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Directory of uploaded widget images; created on access. */
export function uploadsDir(): string {
  const dir = path.join(dataDir(), "uploads");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
