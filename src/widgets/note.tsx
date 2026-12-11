"use client";

/**
 * HomeHub — the "Note" widget: free text with a light markdown.
 *
 * Hand-rolled on purpose (no dependency): blank lines split paragraphs, "# " lines are headings,
 * "- " and "1. " lines are lists, and inline **bold**, *italic*, `code` and [link](url) are
 * recognised. Everything else renders as plain text, so a note can never inject markup.
 */

import { StickyNote } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { WidgetCaption } from "@/widgets/widget-caption";

/** Inline markup: **bold**, *italic*, `code`, [label](url) — anything else stays plain text. */
function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
  let last = 0;
  let count = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];
    const key = `${keyPrefix}-${count++}`;
    if (token.startsWith("**")) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("*")) {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith("`")) {
      nodes.push(
        <code key={key} className="rounded bg-base-200 px-1 py-0.5 font-mono text-[0.85em]">
          {token.slice(1, -1)}
        </code>,
      );
    } else {
      const link = token.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      const href = link?.[2] ?? "";
      // Only web and relative links become anchors; anything else stays plain text.
      if (link && (/^https?:\/\//i.test(href) || href.startsWith("/"))) {
        nodes.push(
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="link widget-no-drag"
          >
            {link[1]}
          </a>,
        );
      } else {
        nodes.push(token);
      }
    }
    last = match.index + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

/** Block markup: headings, bullet/numbered lists and paragraphs, split by blank lines. */
function renderBlocks(text: string): ReactNode[] {
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    const key = `p-${blocks.length}`;
    const content = paragraph.join(" ");
    blocks.push(<p key={key}>{renderInline(content, key)}</p>);
    paragraph = [];
  };
  const flushList = () => {
    if (!list) return;
    const key = `l-${blocks.length}`;
    const items = list.items.map((item, index) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: list order is the document order, never reordered
      <li key={index}>{renderInline(item, `${key}-${index}`)}</li>
    ));
    blocks.push(
      list.ordered ? (
        <ol key={key} className="list-decimal pl-5">
          {items}
        </ol>
      ) : (
        <ul key={key} className="list-disc pl-5">
          {items}
        </ul>
      ),
    );
    list = null;
  };

  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      flushParagraph();
      flushList();
      const level = heading[1].length;
      const key = `h-${blocks.length}`;
      const className =
        level === 1
          ? "text-lg font-semibold"
          : level === 2
            ? "text-base font-semibold"
            : "font-semibold";
      blocks.push(
        <p key={key} className={className}>
          {renderInline(heading[2], key)}
        </p>,
      );
      continue;
    }
    const bullet = line.match(/^[-*] +(.*)$/) ?? line.match(/^\d+[.)] +(.*)$/);
    if (bullet) {
      flushParagraph();
      const ordered = /^\d/.test(line);
      if (!list || list.ordered !== ordered) {
        flushList();
        list = { ordered, items: [] };
      }
      list.items.push(bullet[1]);
      continue;
    }
    flushList();
    paragraph.push(line);
  }
  flushParagraph();
  flushList();
  return blocks;
}

export function NoteWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const text = typeof config.text === "string" ? config.text : "";
  const title = typeof config.title === "string" ? config.title : "";
  const showTitle = config.showTitle !== false;

  return (
    <div className="flex h-full flex-col gap-1 overflow-auto p-1">
      <WidgetCaption
        icon={<StickyNote className="size-4" aria-hidden="true" />}
        title={title || t("widgetType.note")}
        showTitle={showTitle}
      />
      <div className="flex flex-col gap-1.5 text-sm">{renderBlocks(text)}</div>
    </div>
  );
}
