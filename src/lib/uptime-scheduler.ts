import { runAllChecks } from "@/lib/uptime-service";

/**
 * Фоновый планировщик виджета «Аптайм»: раз в минуту проверяет все адреса и
 * пишет результаты в БД, чтобы история копилась и когда панель не открыта.
 * Запускается один раз при старте сервера (см. src/instrumentation.ts).
 */

const INTERVAL_MS = 60_000;
const FIRST_RUN_DELAY_MS = 15_000;

let started = false;
let running = false;

export function startUptimeScheduler(): void {
  if (started) return;
  started = true;

  async function tick() {
    if (running) return;
    running = true;
    try {
      await runAllChecks();
    } catch {
      // молча: следующий тик повторит
    } finally {
      running = false;
    }
  }

  setTimeout(() => void tick(), FIRST_RUN_DELAY_MS).unref();
  setInterval(() => void tick(), INTERVAL_MS).unref();
}
