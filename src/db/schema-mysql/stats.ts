import { bigint, datetime, double, index, mysqlTable, text, varchar } from "drizzle-orm/mysql-core";

/* ── Container consumption history (for charts) ── */

export const containerStat = mysqlTable(
  "container_stat",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    connectionId: varchar("connection_id", { length: 64 }).notNull(),
    containerId: varchar("container_id", { length: 191 }).notNull(),
    cpuPercent: double("cpu_percent").notNull().default(0),
    memUsed: bigint("mem_used", { mode: "number" }).notNull().default(0),
    memLimit: bigint("mem_limit", { mode: "number" }).notNull().default(0),
    sampledAt: datetime("sampled_at", { mode: "date" }).notNull(),
  },
  (t) => [index("container_stat_lookup_idx").on(t.connectionId, t.containerId, t.sampledAt)],
);

/* ── Host system metrics history (for charts) ── */

export const systemStat = mysqlTable(
  "system_stat",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    /** The host connection this point belongs to; "" is the local host. */
    connectionId: varchar("connection_id", { length: 64 }).notNull().default(""),
    cpuPercent: double("cpu_percent").notNull().default(0),
    memPercent: double("mem_percent").notNull().default(0),
    diskPercent: double("disk_percent").notNull().default(0),
    /** JSON array of { mount, device, percent }, one entry per real filesystem. */
    disksJson: text("disks_json").notNull().default("[]"),
    sampledAt: datetime("sampled_at", { mode: "date" }).notNull(),
  },
  (t) => [
    index("system_stat_sampled_idx").on(t.sampledAt),
    index("system_stat_host_idx").on(t.connectionId, t.sampledAt),
  ],
);
