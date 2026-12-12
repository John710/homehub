/** Never reuse an upstream session after its destination or credentials change. */
import { createHash } from "node:crypto";
import type { integrationConnection } from "@/db/schema";

export function connectionCacheKey(conn: typeof integrationConnection.$inferSelect): string {
  return `${conn.id}:${createHash("sha256")
    .update(JSON.stringify([conn.baseUrl, conn.authType, conn.secretBlob, conn.extraJson]))
    .digest("hex")}`;
}
