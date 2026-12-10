/**
 * HomeHub — server initialization (Next.js instrumentation).
 * Starts the background uptime check scheduler.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startUptimeScheduler } = await import("@/lib/uptime-scheduler");
    startUptimeScheduler();
  }
}
