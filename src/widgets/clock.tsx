"use client";

import { useEffect, useState } from "react";

export function ClockWidget({ config }: { config: Record<string, unknown> }) {
  const tz = typeof config.tz === "string" && config.tz ? config.tz : undefined;
  const hour12 = config.format === "12";
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  if (!now) return <div className="flex h-full items-center justify-center text-2xl">—</div>;

  const time = new Intl.DateTimeFormat("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12,
    timeZone: tz,
  }).format(now);
  const date = new Intl.DateTimeFormat("ru-RU", {
    weekday: "short",
    day: "2-digit",
    month: "long",
    timeZone: tz,
  }).format(now);

  return (
    <div className="flex h-full flex-col items-center justify-center gap-1">
      <span className="text-2xl font-semibold tabular-nums">{time}</span>
      <span className="text-base-content/60 text-xs">{date}</span>
    </div>
  );
}
