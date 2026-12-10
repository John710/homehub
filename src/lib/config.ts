import { eq } from "drizzle-orm";
import { db } from "@/db";
import { setting } from "@/db/schema";

/** Reads a setting value from the DB (the value is stored as JSON). */
export async function getSetting<T>(key: string): Promise<T | undefined> {
  const row = await db.select().from(setting).where(eq(setting.key, key)).get();
  if (!row) return undefined;
  try {
    return JSON.parse(row.valueJson) as T;
  } catch {
    return undefined;
  }
}

/** Writes a setting (upsert). */
export async function setSetting(key: string, value: unknown): Promise<void> {
  const valueJson = JSON.stringify(value);
  await db
    .insert(setting)
    .values({ key, valueJson })
    .onConflictDoUpdate({ target: setting.key, set: { valueJson } });
}
