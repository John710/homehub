"use client";

export function LinkWidget({ config }: { config: Record<string, unknown> }) {
  const url = typeof config.url === "string" ? config.url : "#";
  const label = typeof config.label === "string" && config.label ? config.label : url;
  const icon = typeof config.icon === "string" ? config.icon : "";
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="widget-no-drag flex h-full flex-col items-center justify-center gap-1 text-center hover:underline"
    >
      {icon ? <span className="text-2xl">{icon}</span> : null}
      <span className="truncate px-2 text-sm font-medium">{label}</span>
    </a>
  );
}
