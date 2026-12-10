import { eq } from "drizzle-orm";
import { db } from "@/db";
import { setting } from "@/db/schema";
import { env } from "@/lib/env";

export type RegistrationMode = "open" | "invite" | "closed";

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

/**
 * Registration mode: the value from the DB overrides env (REGISTRATION_MODE).
 * Allows changing the mode from the admin panel without a restart.
 */
export async function getRegistrationMode(): Promise<RegistrationMode> {
  const value = await getSetting<string>("registration_mode");
  if (value === "open" || value === "invite" || value === "closed") return value;
  return env.REGISTRATION_MODE;
}

export async function setRegistrationMode(mode: RegistrationMode): Promise<void> {
  await setSetting("registration_mode", mode);
}
