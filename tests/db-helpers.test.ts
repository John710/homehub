/** Exercise MySQL's update/readback path against two users without a production database. */
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { it } from "node:test";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import { mysqlTable, varchar } from "drizzle-orm/mysql-core";
import { drizzle } from "drizzle-orm/mysql-proxy";

it("does not return another user's row after an ownership-filtered MySQL update", async () => {
  const sqlite = new Database(":memory:");
  sqlite.exec("CREATE TABLE objects (id TEXT PRIMARY KEY, user_id TEXT, title TEXT)");
  sqlite.exec("INSERT INTO objects VALUES ('owned', 'alice', 'A'), ('foreign', 'bob', 'B')");
  const objects = mysqlTable("objects", {
    id: varchar("id", { length: 64 }).primaryKey(),
    userId: varchar("user_id", { length: 64 }),
    title: varchar("title", { length: 191 }),
  });
  const driver = drizzle(async (sql, params, method) => {
    const statement = sqlite.prepare(sql);
    if (method === "all") return { rows: statement.raw().all(...params) };
    const result = statement.run(...params);
    return { rows: [{ insertId: Number(result.lastInsertRowid), affectedRows: result.changes }] };
  });
  const key = "homehub-test-mysql-driver";
  Object.assign(globalThis, { [key]: driver });
  const hook = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === "./index" && context.parentURL?.endsWith("/src/db/helpers.ts")) {
        return {
          url: `data:text/javascript,${encodeURIComponent(`export const dialect = "mysql"; export const db = globalThis[${JSON.stringify(key)}];`)}`,
          shortCircuit: true,
        };
      }
      return nextResolve(specifier, context);
    },
  });
  try {
    const { updateReturning } = await import("@/db/helpers");
    assert.equal(
      await updateReturning(
        objects,
        objects.id,
        "foreign",
        { title: "changed" },
        eq(objects.userId, "alice"),
      ),
      undefined,
    );
    const owned = await updateReturning(
      objects,
      objects.id,
      "owned",
      { title: "updated" },
      eq(objects.userId, "alice"),
    );
    assert.equal(owned?.title, "updated");
    assert.deepEqual(sqlite.prepare("SELECT title FROM objects WHERE id = 'foreign'").get(), {
      title: "B",
    });
  } finally {
    hook.deregister();
    Reflect.deleteProperty(globalThis, key);
    sqlite.close();
  }
});
