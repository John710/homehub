/** Optional per-connection IPinfo Lite upload; no client-supplied filesystem paths. */
import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { withDbLock } from "@/lib/db-lock";
import {
  GeoDatabaseError,
  geoDatabaseStatus,
  removeGeoDatabase,
  replaceGeoDatabase,
} from "@/lib/geoip";
import { MAX_GEOIP_BYTES } from "@/lib/geoip-types";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";

type Context = { params: Promise<{ id: string }> };
let uploadsInFlight = 0;

async function owned(id: string, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: integrationConnection.id })
    .from(integrationConnection)
    .where(
      and(
        eq(integrationConnection.id, id),
        eq(integrationConnection.userId, userId),
        eq(integrationConnection.providerKind, "infra"),
        eq(integrationConnection.providerId, "crowdsec"),
      ),
    )
    .limit(1);
  return Boolean(row);
}

async function failure(code: string, status: number) {
  return Response.json(await apiErrorBody(code), { status });
}

/** Enforce the limit while streaming, including absent or dishonest Content-Length. */
async function readDatabase(request: Request): Promise<Buffer> {
  const length = request.headers.get("content-length");
  if (length && (!/^\d+$/.test(length) || Number(length) > MAX_GEOIP_BYTES))
    throw new GeoDatabaseError("TOO_LARGE");
  if (!request.body) throw new GeoDatabaseError("GEOIP_INVALID");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => reject(new GeoDatabaseError("GEOIP_INVALID")), 30_000);
  });
  try {
    for (;;) {
      const { value, done } = await Promise.race([reader.read(), deadline]);
      if (done) break;
      size += value.byteLength;
      if (size > MAX_GEOIP_BYTES) throw new GeoDatabaseError("TOO_LARGE");
      chunks.push(value);
    }
    return Buffer.concat(chunks, size);
  } finally {
    clearTimeout(timeout);
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function GET(_request: Request, { params }: Context) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return failure("UNAUTHORIZED", 401);
  const { id } = await params;
  if (!(await owned(id, session.user.id))) return failure("NOT_FOUND", 404);
  return Response.json({ geoip: await geoDatabaseStatus(id) });
}

export async function PUT(request: Request, { params }: Context) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return failure("UNAUTHORIZED", 401);
  const { id } = await params;
  if (!(await owned(id, session.user.id))) return failure("NOT_FOUND", 404);
  // One bounded upload at a time prevents concurrent 64 MiB buffers filling the heap.
  if (uploadsInFlight) return failure("UNAVAILABLE", 503);
  uploadsInFlight++;
  try {
    const bytes = await readDatabase(request);
    return await withDbLock(`geoip:${id}`, async () => {
      // Reading the request happens before taking the lease. A removed connection
      // must not acquire an orphan file after its DELETE has finished.
      if (!(await owned(id, session.user.id))) return failure("NOT_FOUND", 404);
      await replaceGeoDatabase(id, bytes);
      return Response.json({ geoip: await geoDatabaseStatus(id) });
    });
  } catch (error) {
    if (error instanceof GeoDatabaseError)
      return failure(error.code, error.code === "TOO_LARGE" ? 413 : 400);
    console.warn("CrowdSec geodatabase upload failed");
    return failure("UNAVAILABLE", 503);
  } finally {
    uploadsInFlight--;
  }
}

export async function DELETE(request: Request, { params }: Context) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return failure("UNAUTHORIZED", 401);
  const { id } = await params;
  return withDbLock(`geoip:${id}`, async () => {
    if (!(await owned(id, session.user.id))) return failure("NOT_FOUND", 404);
    await removeGeoDatabase(id);
    return Response.json({ geoip: await geoDatabaseStatus(id) });
  });
}
