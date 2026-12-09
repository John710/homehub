import fs from "node:fs";
import path from "node:path";

/** Каталог данных (рядом с SQLite), как в src/db/index.ts. */
export function dataDir(): string {
  const file = (process.env.DATABASE_URL ?? "file:./data/homehub.db").replace(/^file:/, "");
  const abs = path.isAbsolute(file) ? file : path.resolve(process.cwd(), file);
  return path.dirname(abs);
}

/** Каталог аватаров; создаётся при обращении. */
export function avatarsDir(): string {
  const dir = path.join(dataDir(), "uploads", "avatars");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Каталог загруженных изображений виджетов; создаётся при обращении. */
export function uploadsDir(): string {
  const dir = path.join(dataDir(), "uploads");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
