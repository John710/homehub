/** Optional integration check. TEST_MYSQL_URL must name an empty, disposable database. */
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createPool } from "mysql2/promise";
import { migrateMysql } from "./mysql-migrate.mjs";

if (!process.env.TEST_MYSQL_URL) throw new Error("Set TEST_MYSQL_URL to a disposable database");
const pool = createPool(process.env.TEST_MYSQL_URL);
try {
  const [tables] = await pool.query("SHOW TABLES");
  assert.equal(tables.length, 0, "Refusing to test against a nonempty database");
  const folder = fileURLToPath(new URL("../drizzle-mysql", import.meta.url));
  await migrateMysql(pool, folder);
  const [[journal]] = await pool.query("SELECT COUNT(*) AS n FROM __drizzle_migrations");
  assert.equal(Number(journal.n), 17);
  await migrateMysql(pool, folder);
  // Simulate DDL completion followed by a crash before its journal write.
  await pool.query(
    "DELETE FROM __drizzle_migrations WHERE created_at=(SELECT latest FROM (SELECT MAX(created_at) AS latest FROM __drizzle_migrations) AS m)",
  );
  await migrateMysql(pool, folder);
  const [[constraints]] = await pool.query(
    "SELECT COUNT(*) AS n FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE()",
  );
  assert.equal(Number(constraints.n), 11);
  await pool.query(
    "INSERT INTO user(id,name,email,created_at,updated_at) VALUES ('migration-test','Test','migration@example.com',NOW(),NOW())",
  );
  await pool.query(
    "INSERT INTO page(id,user_id,title,slug,created_at,updated_at) VALUES ('migration-page','migration-test','Test','migration',NOW(),NOW())",
  );
  await pool.query(
    "INSERT INTO widget(id,page_id,type,created_at,updated_at) VALUES ('migration-widget','migration-page','clock',NOW(),NOW())",
  );
  await pool.query("DELETE FROM user WHERE id='migration-test'");
  const [[widgets]] = await pool.query("SELECT COUNT(*) AS n FROM widget");
  assert.equal(Number(widgets.n), 0);
  await pool.query(
    "INSERT INTO container_stat(id,connection_id,container_id,mem_used,mem_limit,sampled_at) VALUES ('stat','connection','container',8589934592,17179869184,NOW())",
  );
  const [[stat]] = await pool.query(
    "SELECT mem_used,mem_limit FROM container_stat WHERE id='stat'",
  );
  assert.equal(Number(stat.mem_used), 8589934592);
  assert.equal(Number(stat.mem_limit), 17179869184);
  console.log(
    "MySQL: clean install, repeated startup, interrupted journal recovery, 11 foreign keys, cascading deletion and 64-bit memory PASS",
  );
} finally {
  await pool.end();
}
