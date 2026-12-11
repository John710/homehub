import { boolean, datetime, index, int, mysqlTable, text, varchar } from "drizzle-orm/mysql-core";
import { widget } from "./pages";

/* ── Availability check history (the "Uptime" widget) ── */

export const statusSample = mysqlTable(
  "status_sample",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    widgetId: varchar("widget_id", { length: 64 })
      .notNull()
      .references(() => widget.id, { onDelete: "cascade" }),
    // TEXT on purpose: long check URLs must insert fine; the MySQL lookup index
    // covers (widget_id, checked_at) only (a TEXT column needs a prefix length).
    url: text("url").notNull(),
    ok: boolean("ok").notNull(),
    /** Response code; NULL — the request failed (network/timeout). */
    statusCode: int("status_code"),
    latencyMs: int("latency_ms").notNull().default(0),
    checkedAt: datetime("checked_at", { mode: "date" }).notNull(),
  },
  (t) => [index("status_sample_widget_idx").on(t.widgetId, t.checkedAt)],
);
