import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody, localizedErrorMessage } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { type AuthType, buildAuth } from "@/lib/connections";
import { decryptSecret } from "@/lib/crypto";
import { HttpError, httpRequest } from "@/lib/http";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { SsrfError } from "@/lib/ssrf";

const proxyBodySchema = z
  .object({
    /** Absolute target URL. Either this is given, or connectionId (+path). */
    url: z.string().url("Invalid URL").optional(),
    /** Relative path from the connection's baseUrl. */
    path: z.string().trim().max(400).optional(),
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).optional(),
    headers: z.record(z.string(), z.string()).optional(),
    body: z
      .string()
      .max(64 * 1024)
      .optional(),
    connectionId: z.string().min(1).optional(),
  })
  .refine((data) => Boolean(data.url || data.connectionId), {
    message: "url or connectionId is required",
  });

/**
 * POST /api/proxy — a server-side HTTP request on behalf of the user.
 * The SSRF check lives in lib/http (assertUrlAllowed + resolver at connect time).
 * The connection secret is applied only to its own origin (lib/connections).
 */
export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });
  }

  const parsed = proxyBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION", { issues: parsed.error.issues }), {
      status: 400,
    });
  }

  let targetUrl = parsed.data.url ?? null;
  let authHeaders: Record<string, string> = {};
  let insecureTls = false;

  if (parsed.data.connectionId) {
    const [conn] = await db
      .select()
      .from(integrationConnection)
      .where(
        and(
          eq(integrationConnection.id, parsed.data.connectionId),
          eq(integrationConnection.userId, session.user.id),
        ),
      )
      .limit(1);
    if (!conn) {
      return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
    }
    if (!targetUrl) {
      try {
        targetUrl = new URL(parsed.data.path ?? "/", conn.baseUrl).toString();
      } catch {
        return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
      }
    }
    const secret = conn.secretBlob ? decryptSecret(conn.secretBlob) : null;
    const extra = safeJson(conn.extraJson);
    // The opt-in belongs to this connection's origin, never an arbitrary URL.
    insecureTls =
      extra.allowInsecureTls === true && new URL(targetUrl).origin === new URL(conn.baseUrl).origin;
    const built = buildAuth(conn.authType as AuthType, secret, extra, targetUrl, conn.baseUrl);
    authHeaders = built.headers;
    targetUrl = built.url;
  }

  if (!targetUrl) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }

  try {
    const res = await httpRequest(targetUrl, {
      method: parsed.data.method ?? "GET",
      headers: { ...authHeaders, ...(parsed.data.headers ?? {}) },
      body: parsed.data.body,
      timeoutMs: 8000,
      maxBytes: 256 * 1024,
      insecureTls,
    });
    return NextResponse.json({
      status: res.status,
      contentType: res.headers.get("content-type") ?? null,
      text: res.text,
    });
  } catch (err) {
    if (err instanceof SsrfError) {
      return NextResponse.json(
        { error: "SSRF", message: await localizedErrorMessage(err) },
        { status: 400 },
      );
    }
    if (err instanceof HttpError) {
      return NextResponse.json(
        { error: "HTTP", message: await localizedErrorMessage(err) },
        { status: err.status },
      );
    }
    throw err;
  }
}

function safeJson(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
