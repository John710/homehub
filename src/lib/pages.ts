import { z } from "zod";

/** Page creation schema. Unknown fields are dropped. */
export const pageCreateSchema = z.object({
  title: z.string().trim().min(1, "Название обязательно").max(80, "Слишком длинное название"),
  icon: z.string().trim().max(64).optional(),
  template: z.string().trim().max(40).optional(),
});

/** Page update schema (all fields optional). */
export const pageUpdateSchema = z
  .object({
    title: z.string().trim().min(1).max(80).optional(),
    icon: z.string().trim().max(64).nullable().optional(),
    position: z.number().int().min(0).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: "Нет полей для обновления" });

export type PageCreateInput = z.infer<typeof pageCreateSchema>;
export type PageUpdateInput = z.infer<typeof pageUpdateSchema>;

/** A page in a shape suitable for passing to a client component. */
export interface PageSummary {
  id: string;
  title: string;
  slug: string;
  icon: string | null;
  /** Start page: always exists, opens at "/", is not created or deleted. */
  isStart: boolean;
}

/**
 * Reserved slug of the start page. It is auto-created for every user,
 * opens at "/" and cannot be deleted; the slug generator does not reuse it.
 */
export const START_SLUG = "home";
