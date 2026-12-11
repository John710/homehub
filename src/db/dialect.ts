/**
 * HomeHub — which database dialect a DATABASE_URL selects.
 *
 * No URL (or a `file:` path) is SQLite — the zero-config default: the panel runs
 * on one container with the file in its data volume. `postgres://…` selects the
 * PostgreSQL driver, `mysql://…` the MySQL/MariaDB one; everything else about the
 * app is dialect-agnostic (schema copies under schema-sqlite/schema-pg/schema-mysql,
 * migrations in drizzle/, drizzle-pg/, drizzle-mysql/).
 */

export type Dialect = "sqlite" | "pg" | "mysql";

export const databaseUrl = process.env.DATABASE_URL ?? "file:./data/homehub.db";

export function dialectOf(url: string | undefined): Dialect {
  if (!url) return "sqlite";
  if (/^(postgres|postgresql):\/\//.test(url)) return "pg";
  if (/^mysql:\/\//.test(url)) return "mysql";
  return "sqlite";
}

export const dialect: Dialect = dialectOf(process.env.DATABASE_URL);
