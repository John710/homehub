import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import {
  fetchBackups,
  fetchClusterInfo,
  fetchGuestSnapshots,
  fetchGuestStatus,
  fetchHa,
  fetchNodeNetwork,
  fetchNodeStatus,
  fetchProxmoxResources,
  fetchReplication,
  fetchRrd,
  fetchTasks,
  type GuestAction,
  type GuestKind,
  guestAction,
} from "@/lib/proxmox-api";

/**
 * /api/proxmox — the Proxmox widgets' data through a connection (the token stays server-side).
 *
 * GET  ?connectionId=<id>                                   → {resources} (the cluster widget)
 * GET  ?connectionId=<id>&kind=node&node=<name>             → node status line
 * GET  ?connectionId=<id>&kind=guest&node=&vmid=&guestKind= → {status, snapshots}
 * GET  ?connectionId=<id>&kind=tasks|backups|cluster|replication|ha
 * GET  ?connectionId=<id>&kind=network&node=<name>          → node interfaces
 * GET  ?connectionId=<id>&kind=rrd&node=&targetKind=&vmid=&timeframe=day|week|month
 * POST {connectionId, node, guestKind, vmid, action}        → guest power action
 */

async function loadConnection(connectionId: string, userId: string) {
  const [conn] = await db
    .select()
    .from(integrationConnection)
    .where(
      and(
        eq(integrationConnection.id, connectionId),
        eq(integrationConnection.userId, userId),
        eq(integrationConnection.providerId, "proxmox"),
      ),
    )
    .limit(1);
  return conn ?? null;
}

function guestKindOf(value: string | null): GuestKind {
  return value === "lxc" ? "lxc" : "vm";
}

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const params = new URL(request.url).searchParams;
  const connectionId = params.get("connectionId") ?? "";
  if (!connectionId) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }
  const conn = await loadConnection(connectionId, session.user.id);
  if (!conn) {
    return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
  }

  const kind = params.get("kind") ?? "resources";
  const node = params.get("node") ?? "";
  const vmid = params.get("vmid") ?? "";
  const guestKind = guestKindOf(params.get("guestKind"));

  try {
    switch (kind) {
      case "node":
        if (!node) return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
        return NextResponse.json({ status: await fetchNodeStatus(conn, node) });
      case "guest-status":
      case "snapshots": {
        if (!node || !vmid)
          return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
        if (kind === "snapshots") {
          return NextResponse.json({
            snapshots: await fetchGuestSnapshots(conn, guestKind, node, vmid),
          });
        }
        return NextResponse.json({ status: await fetchGuestStatus(conn, guestKind, node, vmid) });
      }
      case "guest": {
        if (!node || !vmid)
          return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
        const [status, snapshots] = await Promise.all([
          fetchGuestStatus(conn, guestKind, node, vmid),
          fetchGuestSnapshots(conn, guestKind, node, vmid),
        ]);
        return NextResponse.json({ status, snapshots });
      }
      case "tasks":
        return NextResponse.json({ tasks: await fetchTasks(conn) });
      case "backups": {
        const backups = await fetchBackups(conn);
        return NextResponse.json(backups);
      }
      case "cluster":
        return NextResponse.json({ info: await fetchClusterInfo(conn) });
      case "replication":
        return NextResponse.json({ jobs: await fetchReplication(conn) });
      case "ha":
        return NextResponse.json(await fetchHa(conn));
      case "network":
        if (!node) return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
        return NextResponse.json({ interfaces: await fetchNodeNetwork(conn, node) });
      case "rrd": {
        if (!node) return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
        const targetKind = params.get("targetKind");
        const timeframe = params.get("timeframe") ?? "day";
        if (!["day", "week", "month"].includes(timeframe)) {
          return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
        }
        const points =
          targetKind === "vm" || targetKind === "lxc"
            ? await fetchRrd(conn, { kind: targetKind, node, vmid, timeframe })
            : await fetchRrd(conn, { kind: "node", node, timeframe });
        return NextResponse.json({ points });
      }
      default:
        return NextResponse.json({ resources: await fetchProxmoxResources(conn) });
    }
  } catch (err) {
    console.warn({ err: err instanceof Error ? err.message : String(err) }, "proxmox api failed");
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}

const actionSchema = z.object({
  connectionId: z.string().trim().min(1).max(64),
  node: z.string().trim().min(1).max(80),
  vmid: z.string().trim().min(1).max(20),
  guestKind: z.enum(["vm", "lxc"]).default("vm"),
  action: z.enum(["start", "stop", "shutdown", "reboot", "suspend", "resume"]),
});

export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }
  const conn = await loadConnection(parsed.data.connectionId, session.user.id);
  if (!conn) {
    return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
  }

  try {
    await guestAction(
      conn,
      parsed.data.guestKind,
      parsed.data.node,
      parsed.data.vmid,
      parsed.data.action as GuestAction,
    );
    return NextResponse.json({ success: true });
  } catch (err) {
    console.warn({ err: err instanceof Error ? err.message : String(err) }, "proxmox api failed");
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}
