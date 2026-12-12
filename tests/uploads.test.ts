/** Uploaded files must live on persistent storage for every database dialect. */
import assert from "node:assert/strict";
import path from "node:path";
import { afterEach, it } from "node:test";
import { env } from "@/lib/env";
import { dataDir } from "@/lib/uploads";

const originalUrl = env.DATABASE_URL;
const originalDir = env.DATA_DIR;
afterEach(() => {
  env.DATABASE_URL = originalUrl;
  env.DATA_DIR = originalDir;
});

it("places uploads beside the SQLite database, on the volume for network databases, or in DATA_DIR", () => {
  env.DATA_DIR = undefined;
  env.DATABASE_URL = "file:./custom/homehub.db";
  assert.equal(dataDir(), path.resolve("custom"));

  for (const scheme of ["postgres", "postgresql", "mysql"]) {
    env.DATABASE_URL = `${scheme}://user:password@db/homehub`;
    assert.equal(dataDir(), path.resolve("data"));
  }

  env.DATA_DIR = "persistent-files";
  for (const url of ["file:./custom/homehub.db", "postgres://db/homehub", "mysql://db/homehub"]) {
    env.DATABASE_URL = url;
    assert.equal(dataDir(), path.resolve("persistent-files"));
  }
});
