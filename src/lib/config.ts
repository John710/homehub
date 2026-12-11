import { eq } from "drizzle-orm";
import { db } from "@/db";
import { setting } from "@/db/schema";

/** Reads a setting value from the DB (the value is stored as JSON). */
export async function getSetting<T>(key: string): Promise<T | undefined> {
  const [row] = await db.select().from(setting).where(eq(setting.key, key)).limit(1);
  if (!row) return undefined;
  try {
    return JSON.parse(row.valueJson) as T;
  } catch {
    return undefined;
  }
}

/** Writes a setting (upsert: update when present, insert otherwise — dialect-agnostic). */
export async function setSetting(key: string, value: unknown): Promise<void> {
  const valueJson = JSON.stringify(value);
  const [existing] = await db
    .select({ key: setting.key })
    .from(setting)
    .where(eq(setting.key, key))
    .limit(1);
  if (existing) {
    await db.update(setting).set({ valueJson }).where(eq(setting.key, key));
  } else {
    await db.insert(setting).values({ key, valueJson });
  }
}
