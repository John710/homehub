"use client";

/** Notes use standard Markdown/GFM; raw HTML is never injected into the page. */
import { StickyNote } from "lucide-react";
import { useTranslations } from "next-intl";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { normalizeNoteMarkdown } from "@/lib/note-markdown";
import { WidgetCaption } from "@/widgets/widget-caption";

export function NoteWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  return (
    <div className="flex h-full flex-col gap-1 overflow-auto p-1">
      <WidgetCaption
        icon={<StickyNote className="size-4" aria-hidden="true" />}
        title={
          typeof config.title === "string" && config.title ? config.title : t("widgetType.note")
        }
        showTitle={config.showTitle !== false}
      />
      <div className="hh-markdown text-sm">
        <Markdown
          remarkPlugins={[remarkGfm]}
          components={{
            a: ({ children, href }) => (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="link widget-no-drag"
              >
                {children}
              </a>
            ),
            img: ({ src, alt }) =>
              typeof src === "string" && /^(https?:\/\/|\/(?!\/))/i.test(src) ? (
                // biome-ignore lint/performance/noImgElement: owner-provided note images
                <img src={src} alt={alt ?? ""} loading="lazy" className="max-h-40 rounded-field" />
              ) : null,
          }}
        >
          {normalizeNoteMarkdown(typeof config.text === "string" ? config.text : "")}
        </Markdown>
      </div>
    </div>
  );
}
