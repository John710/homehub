import { runContainerStatsChecks } from "@/lib/container-stats";
import { sampleHostStats } from "@/lib/host-metrics";
import { runImageChecks } from "@/lib/image-updates";
import { runNotificationWatchers } from "@/lib/notify-sources";
import { runScheduledSpeedtests } from "@/lib/speedtest";
import { sampleSystemStat } from "@/lib/system-stats";
import { runAllChecks } from "@/lib/uptime-service";

/**
 * Background schedulers: uptime checks, container consumption capture and the notification
 * watchers (once a minute; each watcher throttles itself inside), image update checks
 * (once every 5 minutes; the actual interval is set by the connection).
 * Started once on server start (see src/instrumentation.ts).
 */

const INTERVAL_MS = 60_000;
const IMAGE_INTERVAL_MS = 5 * 60_000;
const FIRST_RUN_DELAY_MS = 15_000;

let started = false;
let running = false;
let runningImages = false;
let runningStats = false;

export function startUptimeScheduler(): void {
  if (started) return;
  started = true;

  async function tick() {
    if (running) return;
    running = true;
    try {
      await runAllChecks();
    } catch {
      // silently: the next tick will retry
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
      // silently: the next tick will retry
    } finally {
      runningImages = false;
    }
  }

  async function statTick() {
    if (runningStats) return;
    runningStats = true;
    try {
      await runContainerStatsChecks();
      await sampleSystemStat();
      await sampleHostStats();
      await runNotificationWatchers();
      await runScheduledSpeedtests();
    } catch {
      // silently: the next tick will retry
    } finally {
      runningStats = false;
    }
  }

  setTimeout(() => void tick(), FIRST_RUN_DELAY_MS).unref();
  setInterval(() => void tick(), INTERVAL_MS).unref();
  setTimeout(() => void imageTick(), FIRST_RUN_DELAY_MS + 5_000).unref();
  setInterval(() => void imageTick(), IMAGE_INTERVAL_MS).unref();
  setTimeout(() => void statTick(), FIRST_RUN_DELAY_MS + 10_000).unref();
  setInterval(() => void statTick(), INTERVAL_MS).unref();
}
