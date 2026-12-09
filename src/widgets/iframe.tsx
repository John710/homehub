"use client";

export function IframeWidget({ config }: { config: Record<string, unknown> }) {
  const url = typeof config.url === "string" ? config.url : "";
  const title = typeof config.title === "string" && config.title ? config.title : "iframe";
  if (!url || url === "https://") {
    return (
      <div className="flex h-full items-center justify-center text-base-content/60 text-sm">
        URL не задан
      </div>
    );
  }
  return (
    <iframe
      src={url}
      title={title}
      className="widget-no-drag h-full w-full border-0"
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
      referrerPolicy="no-referrer"
    />
  );
}
