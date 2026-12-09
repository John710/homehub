"use client";

interface LinkItem {
  url?: string;
  title?: string;
  icon?: string;
}

function readLinks(config: Record<string, unknown>): LinkItem[] {
  return Array.isArray(config.links) ? (config.links as LinkItem[]) : [];
}

const IMAGE_RE = /^(\/|https?:\/\/)/i;
function isImageUrl(value: string): boolean {
  return IMAGE_RE.test(value);
}

export function LinkWidget({ config }: { config: Record<string, unknown> }) {
  const links = readLinks(config);
  const view = config.view === "list" ? "list" : "cards";
  const keyOf = (link: LinkItem) => `${link.url ?? ""}|${link.title ?? ""}|${link.icon ?? ""}`;

  if (links.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-base-content/60 text-sm">
        Нет ссылок
      </div>
    );
  }

  if (view === "list") {
    return (
      <ul className="hh-links flex flex-col">
        {links.map((link) => (
          <li key={keyOf(link)}>
            <a
              href={link.url || "#"}
              target="_blank"
              rel="noopener noreferrer"
              className="widget-no-drag flex items-center gap-2 rounded-field px-2 py-1.5 hover:bg-base-200"
            >
              {link.icon ? (
                isImageUrl(link.icon) ? (
                  // biome-ignore lint/performance/noImgElement: изображение отдаёт наш собственный роут
                  <img src={link.icon} alt="" className="size-5 shrink-0 rounded object-cover" />
                ) : (
                  <span className="text-lg leading-none">{link.icon}</span>
                )
              ) : null}
              <span className="truncate text-sm">{link.title || link.url}</span>
            </a>
          </li>
        ))}
      </ul>
    );
  }

  // Карточки: колонок столько, сколько помещается по ширине виджета.
  return (
    <div className="hh-links grid grid-cols-[repeat(auto-fill,minmax(72px,1fr))] gap-1">
      {links.map((link) => (
        <a
          key={keyOf(link)}
          href={link.url || "#"}
          target="_blank"
          rel="noopener noreferrer"
          className="widget-no-drag flex flex-col items-center justify-center gap-1 rounded-field p-1 text-center hover:bg-base-200"
        >
          {link.icon && isImageUrl(link.icon) ? (
            // biome-ignore lint/performance/noImgElement: изображение отдаёт наш собственный роут
            <img src={link.icon} alt="" className="size-8 rounded object-cover" />
          ) : (
            <span className="text-2xl leading-none">{link.icon || "🔗"}</span>
          )}
          <span className="line-clamp-2 text-xs">{link.title || link.url}</span>
        </a>
      ))}
    </div>
  );
}
