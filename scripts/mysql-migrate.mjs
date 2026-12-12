/** Resume MySQL DDL safely after partial failure; preserve the existing Drizzle journal. */
import { readMigrationFiles } from "drizzle-orm/migrator";

export function compatibleMysqlStatement(statement) {
  // Repair bootstrap SQL at execution time; published migration files remain immutable.
  if (/CREATE UNIQUE INDEX `push_subscription_user_endpoint_unique`/.test(statement)) return null;
  return statement.replace(/text DEFAULT '\{\}'/gi, "text DEFAULT ('{}')");
}

export async function migrateMysql(pool, migrationsFolder) {
  const connection = await pool.getConnection();
  let locked = false;
  try {
    const [[lock]] = await connection.query(
      "SELECT GET_LOCK(CONCAT('homehub:', LEFT(SHA2(DATABASE(),256),48)), 60) AS acquired",
    );
    if (Number(lock.acquired) !== 1) throw new Error("Could not acquire the migration lock");
    locked = true;
    await connection.query(
      "CREATE TABLE IF NOT EXISTS __drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)",
    );
    const [journal] = await connection.query(
      "SELECT created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 1",
    );
    const appliedAt = Number(journal[0]?.created_at ?? 0);
    for (const migration of readMigrationFiles({ migrationsFolder })) {
      if (migration.folderMillis <= appliedAt) continue;
      for (const original of migration.sql) {
        const statement = compatibleMysqlStatement(original);
        if (!statement?.trim()) continue;
        const constraint = statement.match(/ALTER TABLE\s+(\w+)\s+ADD CONSTRAINT\s+(\w+)/i);
        const droppingIndex = statement.match(/DROP INDEX\s+`?(\w+)`?\s+ON\s+`?(\w+)`?/i);
        if (droppingIndex) {
          const [existing] = await connection.query(
            "SELECT INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME=? LIMIT 1",
            [droppingIndex[2], droppingIndex[1]],
          );
          if (!existing.length) continue;
        }
        if (constraint) {
          const [existing] = await connection.query(
            "SELECT CONSTRAINT_NAME FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_NAME=?",
            constraint.slice(1),
          );
          if (existing.length) continue;
        }
        try {
          await connection.query(statement);
        } catch (error) {
          // MySQL commits DDL immediately; a crash before journal insertion can leave these objects behind.
          if (!["ER_TABLE_EXISTS_ERROR", "ER_DUP_FIELDNAME", "ER_DUP_KEYNAME"].includes(error.code))
            throw error;
        }
      }
      await connection.query("INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)", [
        migration.hash,
        migration.folderMillis,
      ]);
    }
    const [redundant] = await connection.query(
      "SELECT INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='push_subscription' AND INDEX_NAME='push_subscription_user_endpoint_unique' LIMIT 1",
    );
    if (redundant.length)
      await connection.query(
        "DROP INDEX push_subscription_user_endpoint_unique ON push_subscription",
      );
  } finally {
    try {
      if (locked)
        await connection.query(
          "SELECT RELEASE_LOCK(CONCAT('homehub:', LEFT(SHA2(DATABASE(),256),48)))",
        );
    } finally {
      connection.release();
    }
  }
}
