import { index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

/* ── Container consumption history (for charts) ── */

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

/* ── Host system metrics history (for charts) ── */

export const systemStat = sqliteTable(
  "system_stat",
  {
    id: text("id").primaryKey(),
    /** The host connection this point belongs to; "" is the local host. */
    connectionId: text("connection_id").notNull().default(""),
    cpuPercent: real("cpu_percent").notNull().default(0),
    memPercent: real("mem_percent").notNull().default(0),
    diskPercent: real("disk_percent").notNull().default(0),
    /** JSON array of { mount, device, percent }, one entry per real filesystem. */
    disksJson: text("disks_json").notNull().default("[]"),
    sampledAt: integer("sampled_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    index("system_stat_sampled_idx").on(t.sampledAt),
    index("system_stat_host_idx").on(t.connectionId, t.sampledAt),
  ],
);
