import { runImageChecks } from "@/lib/image-updates";
import { runAllChecks } from "@/lib/uptime-service";

/**
 * Фоновые планировщики: аптайм-проверки (раз в минуту) и проверки обновлений
 * образов контейнеров (раз в 5 минут; фактический интервал задаёт подключение).
 * Запускается один раз при старте сервера (см. src/instrumentation.ts).
 */

const INTERVAL_MS = 60_000;
const IMAGE_INTERVAL_MS = 5 * 60_000;
const FIRST_RUN_DELAY_MS = 15_000;

let started = false;
let running = false;
let runningImages = false;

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

  async function imageTick() {
    if (runningImages) return;
    runningImages = true;
    try {
      await runImageChecks();
    } catch {
      // молча: следующий тик повторит
    } finally {
      runningImages = false;
    }
  }

  setTimeout(() => void tick(), FIRST_RUN_DELAY_MS).unref();
  setInterval(() => void tick(), INTERVAL_MS).unref();
  setTimeout(() => void imageTick(), FIRST_RUN_DELAY_MS + 5_000).unref();
  setInterval(() => void imageTick(), IMAGE_INTERVAL_MS).unref();
}
