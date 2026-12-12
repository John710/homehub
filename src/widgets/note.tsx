"use client";

/**
 * HomeHub — the "Note" widget: free text with a light markdown (the editor's toolbar writes it).
 *
 * Hand-rolled on purpose (no dependency): blank lines split paragraphs, "# " lines are headings,
 * "- " and "1. " lines are lists (indented ones nest visually), "- [ ] " is a checklist,
 * "> " is a quote and ``` fences are code blocks; inline **bold**, *italic*, ~~strike~~,
 * <u>underline</u>, ==highlight== (and its <mark class="hl-…"> coloured form), `code`,
 * [link](url) and ![image](url) are recognised. Everything else renders as plain text, so a
 * note can never inject markup — only the exact tags above become elements.
 */

import { StickyNote } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { WidgetCaption } from "@/widgets/widget-caption";

const TEXT_COLOR_CLASSES: Record<string, string> = {
  yellow: "text-warning",
  green: "text-success",
  pink: "text-error",
  blue: "text-info",
  violet: "text-secondary",
  mint: "text-emerald-500",
  gray: "text-neutral",
};

const HIGHLIGHT_CLASSES: Record<string, string> = {
  yellow: "bg-warning text-warning-content",
  green: "bg-success text-success-content",
  pink: "bg-error text-error-content",
  blue: "bg-info text-info-content",
  violet: "bg-secondary text-secondary-content",
  mint: "bg-emerald-300 text-emerald-950",
  gray: "bg-neutral text-neutral-content",
};

function isAllowedUrl(href: string): boolean {
  return /^https?:\/\//i.test(href) || href.startsWith("/");
}

/** Inline markup — anything unrecognised stays plain text. */
function renderInline(text: string, keyPrefix: string, depth = 0): ReactNode[] {
  if (depth >= 16) return [text];
  const nodes: ReactNode[] = [];
  const pattern =
    /(!\[[^\]]*\]\([^)\s]+\)|\*\*[^*]+\*\*|~~[^~]+~~|<mark(?:\s+class="hl-(yellow|green|pink|blue|violet|mint|gray)")?>|<span class="tc-(yellow|green|pink|blue|violet|mint|gray)">|<u>|==[^=]+==|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
  let last = 0;
  let count = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    let token = match[0];
    const key = `${keyPrefix}-${count++}`;
    const nested = (inner: string) => renderInline(inner, key, depth + 1);
    if (token.startsWith("<")) {
      const tag = token.startsWith("<mark") ? "mark" : token.startsWith("<span") ? "span" : "u";
      const tags = new RegExp(`</?${tag}\\b[^>]*>`, "g");
      tags.lastIndex = pattern.lastIndex;
      let level = 1;
      let close: RegExpExecArray | null = tags.exec(text);
      while (close) {
        level += close[0].startsWith("</") ? -1 : 1;
        if (level === 0) break;
        close = tags.exec(text);
      }
      if (level !== 0 || !close) {
        nodes.push(token);
        last = pattern.lastIndex;
        continue;
      }
      token = text.slice(match.index, tags.lastIndex);
      pattern.lastIndex = tags.lastIndex;
    }
    if (token.startsWith("![")) {
      const image = token.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
      const src = image?.[2] ?? "";
      if (image && isAllowedUrl(src)) {
        nodes.push(
          // biome-ignore lint/performance/noImgElement: the note's own image, linked by the owner
          <img
            key={key}
            src={src}
            alt={image[1]}
            className="max-h-40 rounded-field"
            loading="lazy"
          />,
        );
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith("**")) {
      nodes.push(<strong key={key}>{nested(token.slice(2, -2))}</strong>);
    } else if (token.startsWith("~~")) {
      nodes.push(<del key={key}>{nested(token.slice(2, -2))}</del>);
    } else if (token.startsWith("<mark")) {
      const color = match[2] ?? "yellow";
      const inner = token.replace(/^<mark[^>]*>/, "").replace(/<\/mark>$/, "");
      nodes.push(
        <mark key={key} className={`rounded px-0.5 ${HIGHLIGHT_CLASSES[color]}`}>
          {nested(inner)}
        </mark>,
      );
    } else if (token.startsWith("<span")) {
      const color = match[3] ?? "yellow";
      const inner = token.replace(/^<span[^>]*>/, "").replace(/<\/span>$/, "");
      nodes.push(
        <span key={key} className={TEXT_COLOR_CLASSES[color] ?? TEXT_COLOR_CLASSES.yellow}>
          {nested(inner)}
        </span>,
      );
    } else if (token.startsWith("<u>")) {
      nodes.push(<u key={key}>{nested(token.slice(3, -4))}</u>);
    } else if (token.startsWith("==")) {
      nodes.push(
        <mark key={key} className={`rounded px-0.5 ${HIGHLIGHT_CLASSES.yellow}`}>
          {nested(token.slice(2, -2))}
        </mark>,
      );
    } else if (token.startsWith("*")) {
      nodes.push(<em key={key}>{nested(token.slice(1, -1))}</em>);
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
      if (link && isAllowedUrl(href)) {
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

interface ListItem {
  text: string;
  /** Visual nesting from leading spaces (0..3), two spaces a level. */
  level: number;
  /** Checklist state when the item started with "- [ ]" / "- [x]". */
  task: "todo" | "done" | null;
}

/** Block markup: headings, lists, quotes, code fences and paragraphs, split by blank lines. */
function renderBlocks(text: string): ReactNode[] {
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let quote: string[] = [];
  let list: { ordered: boolean; items: ListItem[] } | null = null;
  let codeLines: string[] | null = null;

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    const key = `p-${blocks.length}`;
    const content = paragraph.join(" ");
    blocks.push(<p key={key}>{renderInline(content, key)}</p>);
    paragraph = [];
  };
  const flushQuote = () => {
    if (quote.length === 0) return;
    const key = `q-${blocks.length}`;
    blocks.push(
      <blockquote key={key} className="border-base-300 border-l-2 pl-2 text-base-content/70">
        {renderInline(quote.join(" "), key)}
      </blockquote>,
    );
    quote = [];
  };
  const flushCode = () => {
    if (codeLines === null) return;
    const key = `c-${blocks.length}`;
    blocks.push(
      <pre key={key} className="overflow-auto rounded-field bg-base-200 p-2 font-mono text-xs">
        {codeLines.join("\n")}
      </pre>,
    );
    codeLines = null;
  };
  const flushList = () => {
    if (!list) return;
    const key = `l-${blocks.length}`;
    const items = list.items.map((item, index) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: list order is the document order, never reordered
      <li key={index} style={item.level > 0 ? { marginLeft: item.level * 14 } : undefined}>
        {item.task !== null ? (
          <span className="flex items-center gap-1.5">
            <input
              type="checkbox"
              className="checkbox checkbox-xs shrink-0"
              checked={item.task === "done"}
              readOnly
            />
            <span className={item.task === "done" ? "text-base-content/50 line-through" : ""}>
              {renderInline(item.text, `${key}-${index}`)}
            </span>
          </span>
        ) : (
          renderInline(item.text, `${key}-${index}`)
        )}
      </li>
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
  const flushAll = () => {
    flushParagraph();
    flushQuote();
    flushList();
    flushCode();
  };

  for (const rawLine of text.split("\n")) {
    if (codeLines !== null) {
      if (rawLine.trim().startsWith("```")) flushCode();
      else codeLines.push(rawLine);
      continue;
    }
    if (rawLine.trim().startsWith("```")) {
      flushAll();
      codeLines = [];
      continue;
    }
    const line = rawLine.trim();
    if (!line) {
      flushAll();
      continue;
    }
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      flushAll();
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
    if (line.startsWith("> ")) {
      flushParagraph();
      flushList();
      quote.push(line.slice(2));
      continue;
    }
    flushQuote();
    const bullet = rawLine.match(/^(\s*)([-*]|\d+[.)])\s+(.*)$/);
    if (bullet) {
      flushParagraph();
      const ordered = /\d/.test(bullet[2]);
      if (!list || list.ordered !== ordered) {
        flushList();
        list = { ordered, items: [] };
      }
      let itemText = bullet[3];
      let task: ListItem["task"] = null;
      const taskMatch = itemText.match(/^\[( |x|X)\]\s+(.*)$/);
      if (taskMatch) {
        task = taskMatch[1] === " " ? "todo" : "done";
        itemText = taskMatch[2];
      }
      const indent = bullet[1].replace(/\t/g, "  ").length;
      list.items.push({ text: itemText, level: Math.min(3, Math.floor(indent / 2)), task });
      continue;
    }
    flushList();
    paragraph.push(line);
  }
  flushAll();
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
