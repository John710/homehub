import type { WidgetType } from "@/lib/widgets";

export interface TemplateWidget {
  type: WidgetType;
  config: Record<string, unknown>;
  layout: { x: number; y: number; w: number; h: number };
}

export interface PageTemplate {
  id: string;
  name: string;
  description: string;
  widgets: TemplateWidget[];
}

/** Built-in page templates. Extensible: a new template is an entry in the list. */
export const PAGE_TEMPLATES: PageTemplate[] = [
  { id: "blank", name: "Пустая", description: "Без виджетов", widgets: [] },
  {
    id: "links",
    name: "Быстрые ссылки",
    description: "Ряд ссылок-плиток",
    widgets: [
      {
        type: "link",
        config: {
          links: [
            { url: "https://example.com", title: "Ссылка 1" },
            { url: "https://example.com", title: "Ссылка 2" },
            { url: "https://example.com", title: "Ссылка 3" },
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
