import { bigint, doublePrecision, index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/* ── Container consumption history (for charts) ── */

export const containerStat = pgTable(
  "container_stat",
  {
    id: text("id").primaryKey(),
    connectionId: text("connection_id").notNull(),
    containerId: text("container_id").notNull(),
    cpuPercent: doublePrecision("cpu_percent").notNull().default(0),
    memUsed: bigint("mem_used", { mode: "number" }).notNull().default(0),
    memLimit: bigint("mem_limit", { mode: "number" }).notNull().default(0),
    sampledAt: timestamp("sampled_at").notNull(),
  },
  (t) => [index("container_stat_lookup_idx").on(t.connectionId, t.containerId, t.sampledAt)],
);

/* ── Host system metrics history (for charts) ── */

export const systemStat = pgTable(
  "system_stat",
  {
    id: text("id").primaryKey(),
    /** The host connection this point belongs to; "" is the local host. */
    connectionId: text("connection_id").notNull().default(""),
    cpuPercent: doublePrecision("cpu_percent").notNull().default(0),
    memPercent: doublePrecision("mem_percent").notNull().default(0),
    diskPercent: doublePrecision("disk_percent").notNull().default(0),
    /** JSON array of { mount, device, percent }, one entry per real filesystem. */
    disksJson: text("disks_json").notNull().default("[]"),
    sampledAt: timestamp("sampled_at").notNull(),
  },
  (t) => [
    index("system_stat_sampled_idx").on(t.sampledAt),
    index("system_stat_host_idx").on(t.connectionId, t.sampledAt),
  ],
);
