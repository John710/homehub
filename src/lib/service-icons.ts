import { guessIconRef } from "@/lib/selfhst";

/**
 * Встроенные иконки наших сервисов: подставляются сразу, без обращения к selfh.st/icons.
 * Ключ — нормализованное имя (совпадает с guessIconRef по имени образа/сервиса).
 */
export const SERVICE_ICONS: Record<string, string> = {
  familee: "/icons/familee.svg",
  finapp: "/icons/finapp.png",
  homehub: "/icons/homehub.svg",
};

/** Иконка нашего сервиса по имени образа или сервиса, либо undefined. */
export function matchServiceIcon(value: string): string | undefined {
  const ref = guessIconRef(value);
  return ref ? SERVICE_ICONS[ref] : undefined;
}
