import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import {
  apiErrorBody,
  localizedErrorMessage,
  translateServerMessage,
} from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { loadHistory, recordStat } from "@/lib/container-stats";
import {
  containerAction,
  containerLogs,
  containerStats,
  dockerVersion,
  inspectContainer,
  listContainers,
} from "@/lib/docker-api";
import { HttpError } from "@/lib/http";
import { checkContainerUpdate, loadUpdates } from "@/lib/image-updates";
import { AGENT_PROVIDER_ID } from "@/lib/infra";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { SsrfError } from "@/lib/ssrf";

const bodySchema = z.object({
  connectionId: z.string().min(1),
  op: z.enum(["list", "inspect", "stats", "action", "version", "update", "updates", "logs"]),
  id: z.string().trim().max(200).optional(),
  ids: z.array(z.string().trim().max(200)).max(100).optional(),
  action: z.enum(["start", "stop", "restart"]).optional(),
});

/** Docker identifiers: a hex id or a name (letters, digits, `_.:-`). */
const ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]*$/;

/**
 * POST /api/docker — a request to the Docker Engine API through a connection.
 * Only fixed operations are allowed; arbitrary paths are unavailable.
 */
export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION", { issues: parsed.error.issues }), {
      status: 400,
    });
  }
  const { op, id, action } = parsed.data;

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
  if (!conn) return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
  // A plain Docker connection or a HomeBro agent (it forwards the Docker API too).
  if (conn.providerId !== "docker" && conn.providerId !== AGENT_PROVIDER_ID) {
    return NextResponse.json(await apiErrorBody("NOT_DOCKER"), { status: 400 });
  }

  const needsId =
    op === "inspect" || op === "stats" || op === "action" || op === "update" || op === "logs";
  if (needsId && (!id || !ID_RE.test(id))) {
    return NextResponse.json(
      { error: "VALIDATION", message: await translateServerMessage("errors.invalidId") },
      { status: 400 },
    );
  }
  if (op === "action" && !action) {
    return NextResponse.json(
      { error: "VALIDATION", message: await translateServerMessage("errors.actionRequired") },
      { status: 400 },
    );
  }

  try {
    switch (op) {
      case "list":
        return NextResponse.json({ containers: await listContainers(conn) });
      case "version": {
        const version = await dockerVersion(conn);
        return NextResponse.json({
          version: version.Version ?? "",
          apiVersion: version.ApiVersion ?? "",
        });
      }
      case "inspect":
        return NextResponse.json({ container: await inspectContainer(conn, id as string) });
      case "stats": {
        const containerId = id as string;
        const stats = await containerStats(conn, containerId);
        await recordStat(conn.id, containerId, stats);
        return NextResponse.json({ stats, history: await loadHistory(conn.id, containerId) });
      }
      case "action": {
        await containerAction(conn, id as string, action as "start" | "stop" | "restart");
        return NextResponse.json({ ok: true });
      }
      case "update": {
        const update = await checkContainerUpdate(conn, id as string);
        return NextResponse.json({
          update: update ?? {
            supported: false,
            updateAvailable: false,
            current: null,
            latest: null,
          },
        });
      }
      case "logs":
        return NextResponse.json({ logs: await containerLogs(conn, id as string) });
      case "updates": {
        const ids = parsed.data.ids ?? (id ? [id] : []);
        return NextResponse.json({ updates: await loadUpdates(conn.id, ids) });
      }
    }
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
    return NextResponse.json({ error: "DOCKER", message: String(err) }, { status: 502 });
  }
}
