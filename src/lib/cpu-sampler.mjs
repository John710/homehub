/** Shared suite CPU sampling; copied inline into HomeBro to preserve its single runtime file. */
export const CPU_SAMPLE_MAX_AGE_MS = 60_000;
export const CPU_SAMPLE_WINDOW_MS = 150;

/** @typedef {{idle: number, total: number}} CpuCounters */
/** @param {CpuCounters} sample */
function usableCpuCounters(sample) {
  return (
    Number.isFinite(sample.idle) &&
    Number.isFinite(sample.total) &&
    sample.idle >= 0 &&
    sample.total >= sample.idle
  );
}

/** @param {CpuCounters} before @param {CpuCounters} after */
export function cpuPercentBetween(before, after) {
  if (!usableCpuCounters(before) || !usableCpuCounters(after)) return 0;
  const total = after.total - before.total;
  const idle = after.idle - before.idle;
  if (total <= 0 || idle < 0) return 0;
  return Math.max(0, Math.min(100, (1 - idle / total) * 100));
}

/**
 * One in-flight measurement serves simultaneous callers. First, stale or reset
 * samples use a short fresh window; recent increasing counters use their delta.
 * @param {() => CpuCounters} read
 * @param {{clock?: () => number, sleep?: (ms: number) => Promise<void>}} options
 * @returns {() => Promise<number>}
 */
export function createCpuSampler(read, options = {}) {
  const clock = options.clock ?? Date.now;
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  /** @type {(CpuCounters & {at: number}) | null} */
  let previous = null;
  /** @type {Promise<number> | null} */
  let pending = null;

  const measure = async () => {
    try {
      const first = read();
      const at = clock();
      const age = previous ? at - previous.at : Number.POSITIVE_INFINITY;
      if (
        previous &&
        age >= 0 &&
        age <= CPU_SAMPLE_MAX_AGE_MS &&
        usableCpuCounters(first) &&
        first.total > previous.total &&
        first.idle >= previous.idle
      ) {
        const value = cpuPercentBetween(previous, first);
        previous = { ...first, at };
        return value;
      }
      await sleep(CPU_SAMPLE_WINDOW_MS);
      const second = read();
      previous = usableCpuCounters(second) ? { ...second, at: clock() } : null;
      return cpuPercentBetween(first, second);
    } catch (error) {
      previous = null;
      throw error;
    }
  };

  return () => {
    pending ??= measure().finally(() => {
      pending = null;
    });
    return pending;
  };
}
