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

/** A file name an upload may have (a uuid and an image extension). */
export const UPLOAD_NAME = /^[A-Za-z0-9-]+\.[a-z0-9]+$/;

/** An uploaded image as the picker and the settings list read it. */
export interface UploadedFile {
  name: string;
  url: string;
  size: number;
  modified: number;
}

/** Every uploaded image, newest first. Sub-directories (avatars) are not part of the library. */
export function listUploads(): UploadedFile[] {
  const dir = uploadsDir();
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && UPLOAD_NAME.test(entry.name))
    .map((entry) => {
      const stat = fs.statSync(path.join(dir, entry.name));
      return {
        name: entry.name,
        url: `/api/uploads/${entry.name}`,
        size: stat.size,
        modified: stat.mtimeMs,
      };
    })
    .sort((a, b) => b.modified - a.modified);
}
