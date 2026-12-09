/**
 * HomeHub — серверная инициализация (Next.js instrumentation).
 * Запускает фоновый планировщик проверок аптайма.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startUptimeScheduler } = await import("@/lib/uptime-scheduler");
    startUptimeScheduler();
  }
}
