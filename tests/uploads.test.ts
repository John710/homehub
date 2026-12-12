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

it("keeps SQLite uploads beside the database", () => {
  env.DATA_DIR = undefined;
  env.DATABASE_URL = "file:./custom/homehub.db";
  assert.equal(dataDir(), path.resolve("custom"));
});

it("uses the data volume for every network database scheme", () => {
  env.DATA_DIR = undefined;
  for (const scheme of ["postgres", "postgresql", "mysql"]) {
    env.DATABASE_URL = `${scheme}://user:password@db/homehub`;
    assert.equal(dataDir(), path.resolve("data"));
  }
});

it("honors an explicit DATA_DIR for SQLite and network databases", () => {
  env.DATA_DIR = "persistent-files";
  for (const url of ["file:./custom/homehub.db", "postgres://db/homehub", "mysql://db/homehub"]) {
    env.DATABASE_URL = url;
    assert.equal(dataDir(), path.resolve("persistent-files"));
  }
});
