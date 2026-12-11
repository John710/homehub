import type { WidgetType } from "@/lib/widgets";

export interface TemplateWidget {
  type: WidgetType;
  config: Record<string, unknown>;
  layout: { x: number; y: number; w: number; h: number };
}

export interface PageTemplate {
  id: string;
  /** Message key (see messages/*.json) for the template name. */
  nameKey: string;
  /** Message key for the template description. */
  descriptionKey: string;
  widgets: TemplateWidget[];
}

/**
 * Built-in page templates. Extensible: a new template is an entry in the list.
 *
 * Seeded link titles are message keys with an index: the pages route translates
 * them into the creator's language when the template is materialized, so the
 * stored widget config never carries a language.
 */
export const PAGE_TEMPLATES: PageTemplate[] = [
  {
    id: "blank",
    nameKey: "templates.blank.name",
    descriptionKey: "templates.blank.description",
    widgets: [],
  },
  {
    id: "links",
    nameKey: "templates.links.name",
    descriptionKey: "templates.links.description",
    widgets: [
      {
        type: "link",
        config: {
          links: [
            { url: "https://example.com", titleKey: "templates.links.linkTitle", titleIndex: 1 },
            { url: "https://example.com", titleKey: "templates.links.linkTitle", titleIndex: 2 },
            { url: "https://example.com", titleKey: "templates.links.linkTitle", titleIndex: 3 },
          ],
          view: "cards",
        },
        layout: { x: 0, y: 0, w: 3, h: 2 },
      },
    ],
  },
];

export function findTemplate(id: string): PageTemplate | undefined {
  return PAGE_TEMPLATES.find((template) => template.id === id);
}
