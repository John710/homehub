import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { widget } from "./pages";

/* ── История проверок доступности (виджет «Аптайм») ── */

export const statusSample = sqliteTable(
  "status_sample",
  {
    id: text("id").primaryKey(),
    widgetId: text("widget_id")
      .notNull()
      .references(() => widget.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    ok: integer("ok", { mode: "boolean" }).notNull(),
    /** Код ответа; NULL — запрос не удался (сеть/таймаут). */
    statusCode: integer("status_code"),
    latencyMs: integer("latency_ms").notNull().default(0),
    checkedAt: integer("checked_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [index("status_sample_widget_idx").on(t.widgetId, t.url, t.checkedAt)],
);
