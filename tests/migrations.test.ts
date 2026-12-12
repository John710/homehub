import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { compatibleMysqlStatement } from "../scripts/mysql-migrate.mjs";

/**
 * The three dialect migration sets must stay in lockstep (same tags, same
 * order): a schema change lands in all three in the same commit, translated
 * per dialect. This guards the journals and the latest migration's presence.
 */

const DIRS = ["drizzle", "drizzle-pg", "drizzle-mysql"];

function journal(dir: string) {
  return JSON.parse(readFileSync(`${dir}/meta/_journal.json`, "utf8")) as {
    entries: { idx: number; tag: string }[];
  };
}

describe("migration journals stay in sync across dialects", () => {
  it("have identical idx/tag sequences", () => {
    const [sqlite, pg, mysql] = DIRS.map(journal);
    const shape = (j: typeof sqlite) => j.entries.map((e) => `${e.idx}:${e.tag}`);
    assert.deepEqual(shape(pg), shape(sqlite));
    assert.deepEqual(shape(mysql), shape(sqlite));
  });

  it("have idx incrementing from 0 and files present for every entry", () => {
    for (const dir of DIRS) {
      const { entries } = journal(dir);
      entries.forEach((entry, i) => {
        assert.equal(entry.idx, i, `${dir} entry ${i}`);
        assert.ok(existsSync(`${dir}/${entry.tag}.sql`), `${dir}/${entry.tag}.sql missing`);
      });
    }
  });

  it("the two-factor migration touches the expected tables in every dialect", () => {
    for (const dir of DIRS) {
      const sql = readFileSync(`${dir}/0011_two_factor.sql`, "utf8");
      assert.match(sql, /two_factor_enabled/, dir);
      assert.match(sql, /two_factor/, dir);
      assert.match(sql, /backup_codes/, dir);
    }
  });
});

describe("mysql bootstrap statement repair", () => {
  it("repairs statements without rewriting published migration files", () => {
    assert.equal(
      compatibleMysqlStatement("params_json text DEFAULT '{}' NOT NULL"),
      "params_json text DEFAULT ('{}') NOT NULL",
    );
    assert.equal(
      compatibleMysqlStatement(
        "CREATE UNIQUE INDEX `push_subscription_user_endpoint_unique` ON t (a,b)",
      ),
      null,
    );
    assert.equal(compatibleMysqlStatement("SELECT 1"), "SELECT 1");
  });
});
