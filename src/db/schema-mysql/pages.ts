import {
  datetime,
  index,
  int,
  mysqlTable,
  text,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import { user } from "./auth";

/* ── Panel pages and widgets ── */

export const page = mysqlTable(
  "page",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    userId: varchar("user_id", { length: 64 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    slug: varchar("slug", { length: 191 }).notNull(),
    icon: text("icon"),
    position: int("position").notNull().default(0),
    createdAt: datetime("created_at", { mode: "date" }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date" }).notNull(),
  },
  (t) => [
    uniqueIndex("page_user_id_slug_unique").on(t.userId, t.slug),
    index("page_user_id_idx").on(t.userId),
  ],
);

/**
 * Widget type:
 *  'link' | 'note' | 'clock' | 'status' | 'api' | 'infra' | 'container'.
 */
export const widget = mysqlTable(
  "widget",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    pageId: varchar("page_id", { length: 64 })
      .notNull()
      .references(() => page.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    providerId: text("provider_id"),
    configJson: text("config_json").notNull().default("{}"),
    layoutX: int("layout_x").notNull().default(0),
    layoutY: int("layout_y").notNull().default(0),
    layoutW: int("layout_w").notNull().default(2),
    layoutH: int("layout_h").notNull().default(2),
    layoutExtraJson: text("layout_extra_json").notNull().default("{}"),
    createdAt: datetime("created_at", { mode: "date" }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date" }).notNull(),
  },
  (t) => [index("widget_page_id_idx").on(t.pageId)],
);
