import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { connectionRaw } from "@/lib/connection-http";
import { AGENT_PROVIDER_ID } from "@/lib/infra";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });
  const { id } = await params;
  const [connection] = await db
    .select()
    .from(integrationConnection)
    .where(
      and(
        eq(integrationConnection.id, id),
        eq(integrationConnection.userId, session.user.id),
        eq(integrationConnection.providerKind, "infra"),
        eq(integrationConnection.providerId, AGENT_PROVIDER_ID),
      ),
    )
    .limit(1);
  if (!connection) return Response.json(await apiErrorBody("NOT_FOUND"), { status: 404 });

  const result = await (async () => {
    try {
      const health = await connectionRaw(connection, "/health", "GET", 4096);
      if (health.status < 200 || health.status >= 300) return "unexpected";
      const identity = JSON.parse(health.text) as {
        ok?: boolean;
        docker?: boolean;
        status?: string;
      } | null;
      if (identity?.ok !== true && identity?.status !== "ok") return "unexpected";
      const metrics = await connectionRaw(connection, "/metrics", "GET", 256 * 1024);
      if (metrics.status === 401 || metrics.status === 403) return "invalidToken";
      if (metrics.status < 200 || metrics.status >= 300) return "unexpected";
      const payload = JSON.parse(metrics.text) as { cpuPercent?: number; uptime?: number } | null;
      if (!Number.isFinite(payload?.cpuPercent) || !Number.isFinite(payload?.uptime))
        return "unexpected";
      return identity.docker === true
        ? "ready"
        : identity.docker === false
          ? "dockerUnavailable"
          : "dockerUnknown";
    } catch (error) {
      return error instanceof SyntaxError ? "unexpected" : "unreachable";
    }
  })();
  return Response.json({ result }, { headers: { "Cache-Control": "private, no-store" } });
}
