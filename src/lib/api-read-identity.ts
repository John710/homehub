/** Read-only integration identity. Any presented bearer credential selects that branch exclusively. */
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { bearerCredential, hashApiKeyToken } from "@/lib/api-key-token";
import { auth } from "@/lib/auth";
export async function readOnlyIdentity(request: Request): Promise<string | null> {
  const credential = bearerCredential(
    request.headers.get("authorization"),
    /^hh_[A-Za-z0-9_-]{43}$/,
  );
  if (credential.present) {
    if (!credential.token) return null;
    const [row] = await db
      .select({ keyId: schema.apiKey.id, userId: schema.user.id, banned: schema.user.banned })
      .from(schema.apiKey)
      .innerJoin(schema.user, eq(schema.user.id, schema.apiKey.userId))
      .where(eq(schema.apiKey.tokenHash, hashApiKeyToken(credential.token)))
      .limit(1);
    if (!row || row.banned) return null;
    await db
      .update(schema.apiKey)
      .set({ lastUsedAt: new Date() })
      .where(and(eq(schema.apiKey.id, row.keyId), eq(schema.apiKey.userId, row.userId)));
    return row.userId;
  }
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return null;
  const [user] = await db
    .select({ id: schema.user.id, banned: schema.user.banned })
    .from(schema.user)
    .where(eq(schema.user.id, session.user.id))
    .limit(1);
  return user && !user.banned ? user.id : null;
}
