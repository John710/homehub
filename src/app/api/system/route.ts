import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { readSystemMetrics } from "@/lib/system-metrics";
import { loadSystemHistory, recordSystemStat } from "@/lib/system-stats";

/** GET /api/system — системные показатели хоста и история для графиков. */
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const metrics = readSystemMetrics();
  recordSystemStat({
    cpuPercent: metrics.cpuPercent,
    memPercent: metrics.memPercent,
    diskPercent: metrics.diskPercent,
  });

  return NextResponse.json({ ...metrics, history: loadSystemHistory() });
}
