import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { user } from "./auth";

/* ── Страницы и виджеты панели ── */

export const page = sqliteTable(
  "page",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    slug: text("slug").notNull(),
    icon: text("icon"),
    position: integer("position").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    uniqueIndex("page_user_id_slug_unique").on(t.userId, t.slug),
    index("page_user_id_idx").on(t.userId),
  ],
);

/**
 * Тип виджета:
 *  'link' | 'note' | 'clock' | 'status' | 'api' | 'infra' | 'container'.
 */
export const widget = sqliteTable(
  "widget",
  {
    id: text("id").primaryKey(),
    pageId: text("page_id")
      .notNull()
      .references(() => page.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    providerId: text("provider_id"),
    configJson: text("config_json").notNull().default("{}"),
    layoutX: integer("layout_x").notNull().default(0),
    layoutY: integer("layout_y").notNull().default(0),
    layoutW: integer("layout_w").notNull().default(2),
    layoutH: integer("layout_h").notNull().default(2),
    layoutExtraJson: text("layout_extra_json").notNull().default("{}"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [index("widget_page_id_idx").on(t.pageId)],
);
