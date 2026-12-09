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

/** Встроенные шаблоны страниц. Расширяемо: новый шаблон — запись в списке. */
export const PAGE_TEMPLATES: PageTemplate[] = [
  { id: "blank", name: "Пустая", description: "Без виджетов", widgets: [] },
  {
    id: "starter",
    name: "Стартовая",
    description: "Часы и заметка",
    widgets: [
      { type: "clock", config: { format: "24" }, layout: { x: 0, y: 0, w: 3, h: 2 } },
      {
        type: "note",
        config: { text: "Добро пожаловать в HomeHub!\nДобавляйте виджеты кнопками сверху." },
        layout: { x: 3, y: 0, w: 5, h: 2 },
      },
    ],
  },
  {
    id: "links",
    name: "Быстрые ссылки",
    description: "Ряд ссылок-плиток",
    widgets: [
      {
        type: "link",
        config: { url: "https://example.com", label: "Ссылка 1" },
        layout: { x: 0, y: 0, w: 2, h: 2 },
      },
      {
        type: "link",
        config: { url: "https://example.com", label: "Ссылка 2" },
        layout: { x: 2, y: 0, w: 2, h: 2 },
      },
      {
        type: "link",
        config: { url: "https://example.com", label: "Ссылка 3" },
        layout: { x: 4, y: 0, w: 2, h: 2 },
      },
    ],
  },
];

export function findTemplate(id: string): PageTemplate | undefined {
  return PAGE_TEMPLATES.find((template) => template.id === id);
}
