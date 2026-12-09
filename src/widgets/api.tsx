"use client";

import { useCallback, useEffect, useState } from "react";

export function ApiWidget({ config }: { config: Record<string, unknown> }) {
  const url = typeof config.url === "string" ? config.url : "";
  const method = config.method === "POST" ? "POST" : "GET";
  const body = typeof config.body === "string" && config.body ? config.body : undefined;
  const connectionId =
    typeof config.connectionId === "string" && config.connectionId
      ? config.connectionId
      : undefined;

  const [content, setContent] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/proxy", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url, method, body, connectionId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(String(data.message ?? data.error ?? "Ошибка запроса"));
        return;
      }
      const text = String(data.text ?? "");
      try {
        setContent(JSON.stringify(JSON.parse(text), null, 2));
      } catch {
        setContent(text);
      }
    } catch {
      setError("Ошибка запроса");
    }
  }, [url, method, body, connectionId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return <p className="text-sm text-red-600 dark:text-red-400">{error}</p>;
  }

  return (
    <pre className="widget-no-drag h-full overflow-auto whitespace-pre-wrap break-words text-xs">
      {content || "…"}
    </pre>
  );
}
