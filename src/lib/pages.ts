import { z } from "zod";

/** Схема создания страницы. Неизвестные поля отбрасываются. */
export const pageCreateSchema = z.object({
  title: z.string().trim().min(1, "Название обязательно").max(80, "Слишком длинное название"),
  icon: z.string().trim().max(64).optional(),
  template: z.string().trim().max(40).optional(),
});

/** Схема обновления страницы (все поля необязательны). */
export const pageUpdateSchema = z
  .object({
    title: z.string().trim().min(1).max(80).optional(),
    icon: z.string().trim().max(64).nullable().optional(),
    position: z.number().int().min(0).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: "Нет полей для обновления" });

export type PageCreateInput = z.infer<typeof pageCreateSchema>;
export type PageUpdateInput = z.infer<typeof pageUpdateSchema>;

/** Страница в форме, пригодной для передачи в клиентский компонент. */
export interface PageSummary {
  id: string;
  title: string;
  slug: string;
  icon: string | null;
  /** Стартовая страница: есть всегда, открывается на "/", не создаётся и не удаляется. */
  isStart: boolean;
}

/**
 * Зарезервированный slug стартовой страницы. Она автосоздаётся у каждого пользователя,
 * открывается на "/" и не может быть удалена; генератор слагов её не переиспользует.
 */
export const START_SLUG = "home";
