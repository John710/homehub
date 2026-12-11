import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { integrationConnection, page, widget } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { connectionJson } from "@/lib/connection-http";
import { bestScore, normalizeQuery } from "@/lib/search";
import { safeJson } from "@/lib/tenant";

/**
 * GET /api/search?q=<term> — one search over everything the panel holds.
 *
 * Groups, in order: the user's pages, the links inside link widgets, the widgets themselves
 * (by caption, text, names and entities in their configs), the user's connections, live
 * Home Assistant entities by friendly name, and FinApp transactions by note. The external
 * sources are best-effort: a dead Home Assistant or FinApp just leaves its group empty, and
 * the Home Assistant catalogues are cached for a minute so typing does not refetch them.
 */

const HA_PROVIDER_ID = "homeassistant";
const FINAPP_PROVIDER_ID = "finapp";
const HA_CACHE_MS = 60_000;

export type SearchAction = "navigate" | "external" | "copy";

export interface SearchItem {
  id: string;
  label: string;
  sublabel?: string;
  action: SearchAction;
  href?: string;
  copyText?: string;
  /** The widget type, for the palette's icon (widget results only). */
  widgetType?: string;
}

interface ScoredItem extends SearchItem {
  score: number;
}

function stringField(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === "string" ? value : "";
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** First line of `text` that matches the query, trimmed and shortened for a result label. */
function matchingLine(text: string, query: string): string | null {
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed && bestScore([trimmed], query) !== null) {
      return trimmed.length > 90 ? `${trimmed.slice(0, 90)}…` : trimmed;
    }
  }
  return null;
}

// ── The Home Assistant catalogue, cached per connection ────────────────────────────────────────

interface HaCatalogueEntry {
  entityId: string;
  name: string;
}

const haCache = new Map<string, { at: number; entities: HaCatalogueEntry[] }>();

async function haCatalogue(
  conn: typeof integrationConnection.$inferSelect,
): Promise<HaCatalogueEntry[]> {
  const cached = haCache.get(conn.id);
  if (cached && Date.now() - cached.at < HA_CACHE_MS) return cached.entities;
  const states = await connectionJson<
    Array<{ entity_id?: string; attributes?: { friendly_name?: string } }>
  >(conn, "/api/states", "GET", 4 * 1024 * 1024);
  const entities = (Array.isArray(states) ? states : [])
    .map((raw) => ({
      entityId: typeof raw.entity_id === "string" ? raw.entity_id : "",
      name: raw.attributes?.friendly_name?.trim() || raw.entity_id || "",
    }))
    .filter((entity) => entity.entityId !== "");
  haCache.set(conn.id, { at: Date.now(), entities });
  return entities;
}

// ── FinApp transactions ────────────────────────────────────────────────────────────────────────

interface FinappTransaction {
  note?: string | null;
  category_name?: string | null;
  account_name?: string | null;
  account_currency?: string | null;
  amount?: string | number | null;
  date?: string | null;
  type?: string | null;
}

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const query = normalizeQuery(new URL(request.url).searchParams.get("q") ?? "");
  if (query.length < 2) return NextResponse.json({ groups: [] });

  const userId = session.user.id;
  const groupItems = new Map<string, ScoredItem[]>();
  const add = (group: string, item: Omit<ScoredItem, "score">, fields: string[]) => {
    const score = bestScore(fields, query);
    if (score === null) return;
    const list = groupItems.get(group) ?? [];
    list.push({ ...item, score });
    groupItems.set(group, list);
  };

  // ── Pages ──────────────────────────────────────────────────────────────────────────────────
  const pages = await db.select().from(page).where(eq(page.userId, userId));
  for (const row of pages) {
    add(
      "pages",
      {
        id: `page-${row.id}`,
        label: row.title,
        action: "navigate",
        href: `/p/${row.slug}`,
      },
      [row.title, row.slug],
    );
  }
  // ── Widgets and their links ────────────────────────────────────────────────────────────────
  const widgetRows = await db
    .select({ widget, pageSlug: page.slug, pageTitle: page.title })
    .from(widget)
    .innerJoin(page, eq(widget.pageId, page.id))
    .where(eq(page.userId, userId));

  const entityWidgetHref = new Map<string, string>();

  for (const { widget: row, pageSlug, pageTitle } of widgetRows) {
    const config = safeJson(row.configJson);
    const widgetId = row.id;
    const widgetHref = `/p/${pageSlug}#w_${widgetId}`;
    const title = stringField(config, "title");
    const record = (value: unknown): Record<string, unknown> =>
      value && typeof value === "object" ? (value as Record<string, unknown>) : {};
    const named = (list: unknown): Record<string, unknown>[] =>
      Array.isArray(list) ? list.map(record) : [];

    if (row.type === "link") {
      for (const link of named(config.links)) {
        const url = stringField(link, "url");
        if (!url) continue;
        const label = stringField(link, "title") || url;
        const group = stringField(link, "group");
        add(
          "links",
          {
            id: `link-${widgetId}-${url}`,
            label,
            sublabel: group || hostOf(url),
            action: "external",
            href: url,
            widgetType: row.type,
          },
          [label, url, group, pageTitle],
        );
      }
    }

    if (row.type === "note") {
      const line = matchingLine(stringField(config, "text"), query);
      if (line) {
        add(
          "widgets",
          {
            id: `widget-${widgetId}`,
            label: line,
            sublabel: pageTitle,
            action: "navigate",
            href: widgetHref,
            widgetType: row.type,
          },
          [line],
        );
      }
    }

    if (row.type === "checklist") {
      for (const item of named(config.items)) {
        const text = stringField(item, "text");
        if (!text) continue;
        add(
          "widgets",
          {
            id: `widget-${widgetId}-${text}`,
            label: text,
            sublabel: pageTitle,
            action: "navigate",
            href: widgetHref,
            widgetType: row.type,
          },
          [text],
        );
      }
    }

    if (row.type === "container") {
      for (const item of named(config.items)) {
        const label = stringField(item, "name") || stringField(item, "id");
        if (!label) continue;
        add(
          "widgets",
          {
            id: `widget-${widgetId}-${label}`,
            label,
            sublabel: stringField(item, "description") || pageTitle,
            action: "navigate",
            href: widgetHref,
            widgetType: row.type,
          },
          [label, stringField(item, "description")],
        );
      }
    }

    if (row.type === "status") {
      for (const item of named(config.items)) {
        const label = stringField(item, "label") || stringField(item, "url");
        if (!label) continue;
        add(
          "widgets",
          {
            id: `widget-${widgetId}-${label}`,
            label,
            sublabel: pageTitle,
            action: "navigate",
            href: widgetHref,
            widgetType: row.type,
          },
          [label, stringField(item, "url")],
        );
      }
      const label = stringField(config, "label") || stringField(config, "url");
      if (label) {
        add(
          "widgets",
          {
            id: `widget-${widgetId}-label`,
            label,
            sublabel: pageTitle,
            action: "navigate",
            href: widgetHref,
            widgetType: row.type,
          },
          [label],
        );
      }
    }

    if (row.type === "weather" || row.type === "clock") {
      const place = stringField(config, "place");
      if (place) {
        add(
          "widgets",
          {
            id: `widget-${widgetId}`,
            label: place,
            sublabel: pageTitle,
            action: "navigate",
            href: widgetHref,
            widgetType: row.type,
          },
          [place, stringField(config, "tz")],
        );
      }
    }

    if (row.type.startsWith("homeassistant-")) {
      const entityIds: string[] = [];
      const single = stringField(config, "entity");
      if (single) entityIds.push(single);
      for (const item of named(config.entities)) {
        if (typeof item === "string") entityIds.push(item);
      }
      if (Array.isArray(config.entities)) {
        for (const item of config.entities) {
          if (typeof item === "string" && !entityIds.includes(item)) entityIds.push(item);
        }
      }
      for (const entityId of entityIds) {
        entityWidgetHref.set(entityId, widgetHref);
        add(
          "widgets",
          {
            id: `widget-${widgetId}-${entityId}`,
            label: entityId,
            sublabel: pageTitle,
            action: "navigate",
            href: widgetHref,
            widgetType: row.type,
          },
          [entityId],
        );
      }
    }

    // Every widget can also be found by its caption.
    if (title) {
      add(
        "widgets",
        {
          id: `widget-${widgetId}`,
          label: title,
          sublabel: pageTitle,
          action: "navigate",
          href: widgetHref,
          widgetType: row.type,
        },
        [title],
      );
    }
  }

  // ── Connections ────────────────────────────────────────────────────────────────────────────
  const connections = await db
    .select()
    .from(integrationConnection)
    .where(eq(integrationConnection.userId, userId));
  for (const conn of connections) {
    const label = conn.baseUrl;
    add(
      "connections",
      {
        id: `connection-${conn.id}`,
        label,
        sublabel: `${conn.providerId} · ${conn.baseUrl}`,
        action: "navigate",
        href: "/settings",
      },
      [label, conn.baseUrl, conn.providerId],
    );
  }

  // ── Live sources: Home Assistant entities and FinApp transactions ──────────────────────────
  const haConnections = connections.filter((conn) => conn.providerId === HA_PROVIDER_ID);
  if (query.length >= 3) {
    for (const conn of haConnections) {
      try {
        const catalogue = await haCatalogue(conn);
        for (const entity of catalogue) {
          const widgetHref = entityWidgetHref.get(entity.entityId);
          add(
            "homeassistant",
            widgetHref
              ? {
                  id: `ha-${entity.entityId}`,
                  label: entity.name,
                  sublabel: entity.entityId,
                  action: "navigate",
                  href: widgetHref,
                  widgetType: "homeassistant-sensor",
                }
              : {
                  id: `ha-${entity.entityId}`,
                  label: entity.name,
                  sublabel: entity.entityId,
                  action: "copy",
                  copyText: entity.entityId,
                  widgetType: "homeassistant-sensor",
                },
            [entity.name, entity.entityId],
          );
        }
      } catch {
        // One unreachable Home Assistant leaves the other groups standing.
      }
    }

    for (const conn of connections.filter((item) => item.providerId === FINAPP_PROVIDER_ID)) {
      try {
        const answer = await connectionJson<{ items?: FinappTransaction[] }>(
          conn,
          `/api/v1/transactions?search=${encodeURIComponent(query)}&limit=5`,
          "GET",
          256 * 1024,
        );
        for (const tx of answer.items ?? []) {
          const label = tx.note?.trim() || tx.category_name || tx.type || "";
          if (!label) continue;
          const amount =
            tx.amount !== null && tx.amount !== undefined && tx.amount !== ""
              ? `${tx.amount}${tx.account_currency ? ` ${tx.account_currency}` : ""}`
              : "";
          const sublabel = [tx.date ?? "", amount, tx.account_name ?? ""]
            .filter(Boolean)
            .join(" · ");
          add(
            "finappTransactions",
            {
              id: `finapp-tx-${conn.id}-${label}-${tx.date ?? ""}`,
              label,
              sublabel: sublabel || undefined,
              action: "external",
              href: conn.baseUrl,
              widgetType: "finapp-add",
            },
            [label, tx.category_name ?? "", tx.account_name ?? ""],
          );
        }
      } catch {
        // One unreachable FinApp leaves the other groups standing.
      }
    }
  }

  const caps: Record<string, number> = {
    pages: 10,
    links: 10,
    widgets: 12,
    connections: 5,
    homeassistant: 16,
    finappTransactions: 10,
  };
  const order = ["pages", "links", "widgets", "connections", "homeassistant", "finappTransactions"];
  const groups = order
    .map((key) => {
      const items = (groupItems.get(key) ?? [])
        .sort((a, b) => a.score - b.score || a.label.localeCompare(b.label))
        .slice(0, caps[key] ?? 10)
        .map(({ score: _score, ...item }) => item);
      return items.length > 0 ? { key, items } : null;
    })
    .filter((group) => group !== null);

  return NextResponse.json({ groups });
}
