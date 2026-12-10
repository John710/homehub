import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { auth } from "@/lib/auth";
import { type AuthType, buildAuth } from "@/lib/connections";
import { decryptSecret } from "@/lib/crypto";
import { computeStats, normalizeContainer, type RawContainer } from "@/lib/docker";
import { HttpError, httpRequest } from "@/lib/http";
import { checkUpdate } from "@/lib/registry";
import { SsrfError } from "@/lib/ssrf";
import { safeJson } from "@/lib/tenant";

const bodySchema = z.object({
  connectionId: z.string().min(1),
  op: z.enum(["list", "inspect", "stats", "action", "version", "update"]),
  id: z.string().trim().max(200).optional(),
  action: z.enum(["start", "stop", "restart"]).optional(),
});

/** Docker-идентификаторы: hex-ид или имя (буквы, цифры, `_.:-`). */
const ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]*$/;

const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;

/**
 * POST /api/docker — запрос к Docker Engine API через подключение.
 * Разрешены только фиксированные операции, произвольные пути недоступны.
 */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION", issues: parsed.error.issues }, { status: 400 });
  }
  const { op, id, action } = parsed.data;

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
  if (!conn) return NextResponse.json({ error: "CONNECTION_NOT_FOUND" }, { status: 404 });
  if (conn.providerId !== "docker") {
    return NextResponse.json({ error: "NOT_DOCKER" }, { status: 400 });
  }
  const connection = conn;

  if (
    (op === "inspect" || op === "stats" || op === "action" || op === "update") &&
    (!id || !ID_RE.test(id))
  ) {
    return NextResponse.json({ error: "VALIDATION", message: "Некорректный id" }, { status: 400 });
  }
  if (op === "action" && !action) {
    return NextResponse.json({ error: "VALIDATION", message: "Нужно действие" }, { status: 400 });
  }

  const secret = conn.secretBlob ? decryptSecret(conn.secretBlob) : null;
  const extra = safeJson(conn.extraJson);

  async function call(path: string, method: "GET" | "POST" = "GET", maxBytes = DEFAULT_MAX_BYTES) {
    const target = new URL(path, connection.baseUrl).toString();
    const built = buildAuth(
      connection.authType as AuthType,
      secret,
      extra,
      target,
      connection.baseUrl,
    );
    const res = await httpRequest(built.url, {
      method,
      headers: built.headers,
      timeoutMs: 12_000,
      maxBytes,
    });
    if (res.status >= 400) {
      throw new HttpError(res.status === 404 ? 404 : 502, `Docker: HTTP ${res.status}`);
    }
    return res.text ? JSON.parse(res.text) : null;
  }

  try {
    switch (op) {
      case "list": {
        const raw = (await call("/containers/json?all=1")) as RawContainer[];
        return NextResponse.json({ containers: raw.map(normalizeContainer) });
      }
      case "version": {
        const raw = (await call("/version")) as { Version?: string; ApiVersion?: string };
        return NextResponse.json({ version: raw.Version ?? "", apiVersion: raw.ApiVersion ?? "" });
      }
      case "inspect": {
        const raw = await call(`/containers/${id}/json`);
        return NextResponse.json({ container: raw });
      }
      case "stats": {
        const raw = await call(`/containers/${id}/stats?stream=false`);
        return NextResponse.json({ stats: computeStats(raw) });
      }
      case "update": {
        const inspect = (await call(`/containers/${id}/json`)) as {
          Config?: { Image?: string };
        };
        const image = inspect?.Config?.Image ?? "";
        if (!image) {
          return NextResponse.json({
            update: { supported: false, updateAvailable: false, current: null, latest: null },
          });
        }
        let repoDigests: string[] = [];
        try {
          const info = (await call(`/images/${image}/json`)) as { RepoDigests?: string[] };
          repoDigests = info?.RepoDigests ?? [];
        } catch {
          repoDigests = [];
        }
        return NextResponse.json({ update: await checkUpdate(image, repoDigests) });
      }
      case "action": {
        await call(`/containers/${id}/${action}`, "POST");
        return NextResponse.json({ ok: true });
      }
    }
  } catch (err) {
    if (err instanceof SsrfError) {
      return NextResponse.json({ error: "SSRF", message: err.message }, { status: 400 });
    }
    if (err instanceof HttpError) {
      return NextResponse.json({ error: "HTTP", message: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "DOCKER", message: String(err) }, { status: 502 });
  }
}
