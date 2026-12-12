import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { type AuthType, buildAuth } from "@/lib/connections";
import { decryptSecret } from "@/lib/crypto";
import { DockerLogDemuxer } from "@/lib/docker";
import { DOCKER_ID_RE } from "@/lib/docker-id";
import { httpStream } from "@/lib/http";
import { AGENT_PROVIDER_ID } from "@/lib/infra";
import { safeJson } from "@/lib/tenant";

/**
 * GET /api/docker/logs?connectionId=<id>&id=<container> — a live tail of one container's logs.
 *
 * The Docker logs endpoint is asked to follow, its multiplexed frames are demultiplexed on the
 * way through (see DockerLogDemuxer in lib/docker.ts) and the plain text is streamed back as
 * the body. The widget reads it with a fetch reader and appends each chunk — a real tail,
 * not a poll. The socket-proxy and the agent both pass the streaming response through.
 */

/** Docker identifiers: a hex id or a name (letters, digits, `_.:-`). */
const ID_RE = DOCKER_ID_RE;

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const url = new URL(request.url);
  const connectionId = url.searchParams.get("connectionId") ?? "";
  const id = url.searchParams.get("id") ?? "";
  if (!connectionId || !ID_RE.test(id)) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }

  const [conn] = await db
    .select()
    .from(integrationConnection)
    .where(
      and(
        eq(integrationConnection.id, connectionId),
        eq(integrationConnection.userId, session.user.id),
      ),
    )
    .limit(1);
  if (!conn || (conn.providerId !== "docker" && conn.providerId !== AGENT_PROVIDER_ID)) {
    return NextResponse.json(await apiErrorBody("NOT_DOCKER"), { status: 400 });
  }

  const secret = conn.secretBlob ? decryptSecret(conn.secretBlob) : null;
  const extra = safeJson(conn.extraJson);
  const target = new URL(
    `/containers/${encodeURIComponent(id)}/logs?stdout=1&stderr=1&follow=1&tail=100`,
    conn.baseUrl,
  ).toString();

  let upstream: Awaited<ReturnType<typeof httpStream>>["response"];
  let closeUpstream: () => void;
  try {
    const built = buildAuth(conn.authType as AuthType, secret, extra, target, conn.baseUrl);
    const stream = await httpStream(built.url, {
      headers: built.headers,
      signal: request.signal,
      insecureTls: extra.allowInsecureTls === true,
    });
    upstream = stream.response;
    closeUpstream = stream.close;
  } catch {
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }

  if (upstream.status !== 200 || !upstream.body) {
    closeUpstream();
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }

  const demuxer = new DockerLogDemuxer();
  const encoder = new TextEncoder();
  const reader = upstream.body.getReader();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          const tail = demuxer.flush();
          if (tail) controller.enqueue(encoder.encode(tail));
          controller.close();
          closeUpstream();
          return;
        }
        const text = demuxer.push(value);
        if (text) controller.enqueue(encoder.encode(text));
      } catch {
        closeUpstream();
        controller.error(new Error("logs stream failed"));
      }
    },
    cancel() {
      closeUpstream();
      void reader.cancel().catch(() => {});
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache",
      connection: "keep-alive",
    },
  });
}
