"use client";

/** Coalesce reads of the same resource and pause periodic reads in hidden tabs. */
import { useCallback, useEffect, useRef, useState } from "react";

interface Resource {
  listeners: Set<(data: unknown, error: string | null) => void>;
  controller?: AbortController;
  pending?: Promise<void>;
  completedAt: number;
}

const resources = new Map<string, Resource>();

export function useServiceData<T>(
  url: string | null,
  pollMs: number,
  paused = false,
  requestBody?: string,
  read?: (url: string, signal: AbortSignal, body?: string) => Promise<T>,
  autoLoad = true,
) {
  const key = url ? JSON.stringify([url, requestBody, read?.name]) : null;
  const [snapshot, setSnapshot] = useState<{
    key: string;
    data: T | null;
    error: string | null;
  } | null>(null);
  const resourceRef = useRef<Resource | null>(null);

  const setData = useCallback(
    (update: T | null | ((previous: T | null) => T | null)) => {
      if (!key) return;
      setSnapshot((previous) => ({
        key,
        error: previous?.key === key ? previous.error : null,
        data:
          typeof update === "function"
            ? (update as (value: T | null) => T | null)(
                previous?.key === key ? previous.data : null,
              )
            : update,
      }));
    },
    [key],
  );

  const loadResource = useCallback(
    async (automatic: boolean) => {
      const resource = resourceRef.current;
      if (!url || !resource || paused) return;
      if (resource.pending) return resource.pending;
      if (automatic && Date.now() - resource.completedAt < Math.min(pollMs / 2, 1000)) return;

      const controller = new AbortController();
      resource.controller = controller;
      const pending = (async () => {
        try {
          const json = read
            ? await read(url, controller.signal, requestBody)
            : await readServiceResponse(url, controller.signal, requestBody);
          if (!controller.signal.aborted) {
            for (const listener of resource.listeners) listener(json, null);
          }
        } catch (reason) {
          if (!controller.signal.aborted) {
            const message = reason instanceof Error ? reason.message : String(reason);
            for (const listener of resource.listeners) listener(null, message);
          }
        } finally {
          if (!controller.signal.aborted) resource.completedAt = Date.now();
          resource.pending = undefined;
        }
      })();
      resource.pending = pending;
      await pending;
    },
    [url, paused, pollMs, requestBody, read],
  );

  const load = useCallback(() => loadResource(false), [loadResource]);

  useEffect(() => {
    if (!key || paused) return;
    const resource = resources.get(key) ?? { listeners: new Set(), completedAt: 0 };
    resources.set(key, resource);
    const listener = (data: unknown, error: string | null) => {
      setSnapshot((previous) => ({
        key,
        error,
        data: error ? (previous?.key === key ? previous.data : null) : (data as T),
      }));
    };
    resource.listeners.add(listener);
    resourceRef.current = resource;
    return () => {
      resourceRef.current = null;
      resource.listeners.delete(listener);
      if (resource.listeners.size === 0) {
        resource.controller?.abort();
        resources.delete(key);
      }
    };
  }, [key, paused]);

  useEffect(() => {
    if (autoLoad) void load();
  }, [autoLoad, load]);

  useEffect(() => {
    if (!key || paused || pollMs <= 0) return;
    const refresh = () => {
      if (!document.hidden) void loadResource(true);
    };
    const timer = window.setInterval(refresh, pollMs);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [key, loadResource, paused, pollMs]);

  return {
    data: snapshot?.key === key ? snapshot.data : null,
    error: snapshot?.key === key ? snapshot.error : null,
    load,
    setData,
  };
}

export async function readServiceResponse(url: string, signal: AbortSignal, body?: string) {
  const response = await fetch(url, {
    signal,
    ...(body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "content-type": "application/json" },
          body,
        }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result?.message ?? "error");
  return result;
}

export async function readProxyJson<T>(
  url: string,
  signal: AbortSignal,
  body?: string,
): Promise<T> {
  const result = (await readServiceResponse(url, signal, body)) as {
    status?: number;
    text?: string;
  };
  if ((result.status ?? 200) >= 400) throw new Error(`HTTP ${result.status}`);
  return JSON.parse(result.text ?? "") as T;
}
