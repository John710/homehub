import { index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

/* ── История потребления контейнеров (для графиков) ── */

export const containerStat = sqliteTable(
  "container_stat",
  {
    id: text("id").primaryKey(),
    connectionId: text("connection_id").notNull(),
    containerId: text("container_id").notNull(),
    cpuPercent: real("cpu_percent").notNull().default(0),
    memUsed: integer("mem_used").notNull().default(0),
    memLimit: integer("mem_limit").notNull().default(0),
    sampledAt: integer("sampled_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [index("container_stat_lookup_idx").on(t.connectionId, t.containerId, t.sampledAt)],
);

/* ── История системных показателей хоста (для графиков) ── */

export const systemStat = sqliteTable(
  "system_stat",
  {
    id: text("id").primaryKey(),
    cpuPercent: real("cpu_percent").notNull().default(0),
    memPercent: real("mem_percent").notNull().default(0),
    diskPercent: real("disk_percent").notNull().default(0),
    sampledAt: integer("sampled_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [index("system_stat_sampled_idx").on(t.sampledAt)],
);
