import { eq } from "drizzle-orm";
import { db } from "@/db";
import { setting } from "@/db/schema";
import { env } from "@/lib/env";

export type RegistrationMode = "open" | "invite" | "closed";

/** Читает значение настройки из БД (значение хранится как JSON). */
export async function getSetting<T>(key: string): Promise<T | undefined> {
  const row = await db.select().from(setting).where(eq(setting.key, key)).get();
  if (!row) return undefined;
  try {
    return JSON.parse(row.valueJson) as T;
  } catch {
    return undefined;
  }
}

/** Записывает настройку (upsert). */
export async function setSetting(key: string, value: unknown): Promise<void> {
  const valueJson = JSON.stringify(value);
  await db
    .insert(setting)
    .values({ key, valueJson })
    .onConflictDoUpdate({ target: setting.key, set: { valueJson } });
}

/**
 * Режим регистрации: значение из БД перекрывает env (REGISTRATION_MODE).
 * Позволяет менять режим из админки без рестарта.
 */
export async function getRegistrationMode(): Promise<RegistrationMode> {
  const value = await getSetting<string>("registration_mode");
  if (value === "open" || value === "invite" || value === "closed") return value;
  return env.REGISTRATION_MODE;
}

export async function setRegistrationMode(mode: RegistrationMode): Promise<void> {
  await setSetting("registration_mode", mode);
}
