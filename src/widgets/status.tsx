"use client";

import { useCallback, useEffect, useState } from "react";

type StatusState = "loading" | "ok" | "fail";

export function StatusWidget({ config }: { config: Record<string, unknown> }) {
  const url = typeof config.url === "string" ? config.url : "";
  const method = config.method === "HEAD" ? "HEAD" : "GET";
  const expectStatus = typeof config.expectStatus === "number" ? config.expectStatus : 200;
  const label = typeof config.label === "string" && config.label ? config.label : url;

  const [state, setState] = useState<StatusState>("loading");
  const [detail, setDetail] = useState("");

  const check = useCallback(async () => {
    setState("loading");
    try {
      const res = await fetch("/api/proxy", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url, method }),
      });
      const data = await res.json();
      if (res.ok && data.status === expectStatus) {
        setState("ok");
        setDetail(`HTTP ${data.status}`);
      } else {
        setState("fail");
        setDetail(data.status ? `HTTP ${data.status}` : String(data.message ?? ""));
      }
    } catch {
      setState("fail");
      setDetail("");
    }
  }, [url, method, expectStatus]);

  useEffect(() => {
    void check();
    const id = window.setInterval(() => void check(), 30_000);
    return () => window.clearInterval(id);
  }, [check]);

  const color = state === "ok" ? "bg-success" : state === "fail" ? "bg-error" : "bg-warning";

  return (
    <div className="flex h-full flex-col justify-center gap-2 px-2">
      <div className="flex items-center gap-2">
        <span className={`inline-block h-3 w-3 rounded-full ${color}`} aria-hidden />
        <span className="truncate text-sm font-medium">{label}</span>
      </div>
      <span className="truncate text-base-content/60 text-xs">{detail || "…"}</span>
    </div>
  );
}
