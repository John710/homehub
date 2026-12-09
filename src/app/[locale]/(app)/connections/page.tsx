import { asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ConnectionsManager } from "@/components/connections/connections-manager";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { auth } from "@/lib/auth";
import type { AuthType, ConnectionSummary } from "@/lib/connections";
import { safeJson } from "@/lib/tenant";

export default async function ConnectionsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  const t = await getTranslations();

  const rows = await db
    .select()
    .from(integrationConnection)
    .where(eq(integrationConnection.userId, session.user.id))
    .orderBy(asc(integrationConnection.providerKind), asc(integrationConnection.providerId));

  const connections: ConnectionSummary[] = rows.map((row) => ({
    id: row.id,
    providerKind: row.providerKind,
    providerId: row.providerId,
    baseUrl: row.baseUrl,
    authType: row.authType as AuthType,
    extra: safeJson(row.extraJson),
    hasSecret: Boolean(row.secretBlob),
  }));

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6">
        <h1 className="font-semibold font-serif text-2xl">{t("connections.title")}</h1>
        <p className="mt-1 text-base-content/60 text-sm">{t("connections.subtitle")}</p>
      </div>
      <ConnectionsManager initialConnections={connections} />
    </div>
  );
}
