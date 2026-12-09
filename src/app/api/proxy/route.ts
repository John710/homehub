import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { auth } from "@/lib/auth";
import { type AuthType, buildAuth } from "@/lib/connections";
import { decryptSecret } from "@/lib/crypto";
import { HttpError, httpRequest } from "@/lib/http";
import { SsrfError } from "@/lib/ssrf";

const proxyBodySchema = z.object({
  url: z.string().url("Некорректный URL"),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).optional(),
  headers: z.record(z.string(), z.string()).optional(),
  body: z
    .string()
    .max(64 * 1024)
    .optional(),
  connectionId: z.string().min(1).optional(),
});

/**
 * POST /api/proxy — серверный HTTP-запрос от имени пользователя.
 * Проверка SSRF лежит в lib/http (assertUrlAllowed + резолвер при подключении).
 * Секрет подключения применяется только к своему origin (см. lib/connections).
 */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const parsed = proxyBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION", issues: parsed.error.issues }, { status: 400 });
  }

  let url = parsed.data.url;
  let authHeaders: Record<string, string> = {};

  if (parsed.data.connectionId) {
    const conn = await db
      .select()
      .from(integrationConnection)
      .where(
        and(
          eq(integrationConnection.id, parsed.data.connectionId),
          eq(integrationConnection.userId, session.user.id),
        ),
      )
      .get();
    if (!conn) {
      return NextResponse.json({ error: "CONNECTION_NOT_FOUND" }, { status: 404 });
    }
    const secret = conn.secretBlob ? decryptSecret(conn.secretBlob) : null;
    const extra = safeJson(conn.extraJson);
    const built = buildAuth(conn.authType as AuthType, secret, extra, url, conn.baseUrl);
    authHeaders = built.headers;
    url = built.url;
  }

  try {
    const res = await httpRequest(url, {
      method: parsed.data.method ?? "GET",
      headers: { ...authHeaders, ...(parsed.data.headers ?? {}) },
      body: parsed.data.body,
      timeoutMs: 8000,
      maxBytes: 256 * 1024,
    });
    return NextResponse.json({
      status: res.status,
      contentType: res.headers.get("content-type") ?? null,
      text: res.text,
    });
  } catch (err) {
    if (err instanceof SsrfError) {
      return NextResponse.json({ error: "SSRF", message: err.message }, { status: 400 });
    }
    if (err instanceof HttpError) {
      return NextResponse.json({ error: "HTTP", message: err.message }, { status: err.status });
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
