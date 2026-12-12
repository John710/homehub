/** Database-backed leases serialize short critical sections across requests and processes. */
import { randomUUID } from "node:crypto";
import { and, eq, lt } from "drizzle-orm";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/helpers";
import { notificationState } from "@/db/schema";
import { stateKey } from "@/lib/state-key";

export async function acquireDbLock(resource: string): Promise<() => Promise<void>> {
  const key = stateKey(`lock:${resource}`);
  const token = randomUUID();
  const deadline = Date.now() + 15_000;
  for (;;) {
    try {
      await db
        .insert(notificationState)
        .values({ id: randomUUID(), stateKey: key, valueJson: token, updatedAt: new Date() });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      await db
        .update(notificationState)
        .set({ valueJson: token, updatedAt: new Date() })
        .where(
          and(
            eq(notificationState.stateKey, key),
            lt(notificationState.updatedAt, new Date(Date.now() - 120_000)),
          ),
        );
    }
    const [row] = await db
      .select({ token: notificationState.valueJson })
      .from(notificationState)
      .where(eq(notificationState.stateKey, key))
      .limit(1);
    if (row?.token === token) break;
    if (Date.now() >= deadline) throw new Error("Resource is busy; retry the request");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const owned = and(eq(notificationState.stateKey, key), eq(notificationState.valueJson, token));
  const heartbeat = setInterval(() => {
    void db
      .update(notificationState)
      .set({ updatedAt: new Date() })
      .where(owned)
      .catch(() => {});
  }, 15_000);
  heartbeat.unref();
  return async () => {
    clearInterval(heartbeat);
    await db.delete(notificationState).where(owned);
  };
}

export async function withDbLock<T>(resource: string, operation: () => Promise<T>): Promise<T> {
  const release = await acquireDbLock(resource);
  try {
    return await operation();
  } finally {
    await release();
  }
}
