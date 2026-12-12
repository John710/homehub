"use client";

/** Abort stale reads and suspend polling in hidden tabs or while editing a draft. */
import { useCallback, useEffect, useRef, useState } from "react";

export function useServiceData<T>(url: string | null, pollMs: number, paused = false) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  const pending = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    const current = ++generation.current;
    pending.current?.abort();
    if (!url || paused) return;
    const controller = new AbortController();
    pending.current = controller;
    try {
      const res = await fetch(url, { signal: controller.signal });
      const json = (await res.json()) as T & { message?: string };
      if (!res.ok) throw new Error(json.message ?? "error");
      if (current !== generation.current || controller.signal.aborted) return;
      setData(json);
      setError(null);
    } catch (err) {
      if (current !== generation.current || controller.signal.aborted) return;
      setError((err as Error).message);
    }
  }, [url, paused]);

  // Changing the poll interval must not erase the last successful response.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new resource resets its data
  useEffect(() => {
    setData(null);
    setError(null);
  }, [url]);
  useEffect(() => {
    void load();
    return () => {
      generation.current++;
      pending.current?.abort();
    };
  }, [load]);
  useEffect(() => {
    if (!url || paused || pollMs <= 0) return;
    const refresh = () => {
      if (!document.hidden) void load();
    };
    const id = window.setInterval(refresh, pollMs);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [url, load, paused, pollMs]);
  return { data, error, load, setData };
}
