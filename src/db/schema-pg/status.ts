import { boolean, index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { widget } from "./pages";

/* ── Availability check history (the "Uptime" widget) ── */

export const statusSample = pgTable(
  "status_sample",
  {
    id: text("id").primaryKey(),
    widgetId: text("widget_id")
      .notNull()
      .references(() => widget.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    ok: boolean("ok").notNull(),
    /** Response code; NULL — the request failed (network/timeout). */
    statusCode: integer("status_code"),
    latencyMs: integer("latency_ms").notNull().default(0),
    checkedAt: timestamp("checked_at").notNull(),
  },
  (t) => [index("status_sample_widget_idx").on(t.widgetId, t.url, t.checkedAt)],
);
