"use client";

/**
 * HomeHub — the Anchor note widgets.
 *
 * "Заметка" displays one Anchor note (picked in the editor) over /api/anchor; its
 * content is a Quill Delta JSON string, rendered here without any HTML injection —
 * only the known inline/block formats become elements. "Создать заметку" is a small
 * form that posts a new note to Anchor. Note storage and editing live in Anchor now;
 * the old in-config text editor is gone.
 */

import { PenLine, StickyNote } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react";
import { WidgetCaption } from "@/widgets/widget-caption";
import { WidgetSkeleton } from "@/widgets/widget-skeleton";

// ── Quill Delta rendering ────────────────────────────────────────────────────────────────────

interface DeltaOp {
  insert?: unknown;
  attributes?: Record<string, unknown>;
}

interface Segment {
  text?: string;
  embed?: Record<string, unknown>;
  attrs: Record<string, unknown>;
}

interface DeltaLine {
  id: number;
  segments: Segment[];
  block: Record<string, unknown>;
}

function isAllowedUrl(href: string): boolean {
  return /^https?:\/\//i.test(href) || href.startsWith("/");
}

function parseDelta(content: string): DeltaOp[] {
  try {
    const parsed = JSON.parse(content) as unknown;
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      const ops = (parsed as { ops?: unknown }).ops;
      if (Array.isArray(ops)) return ops as DeltaOp[];
    }
  } catch {
    // Not JSON — fall through to plain text.
  }
  return content ? [{ insert: content }] : [];
}

function deltaLines(content: string): DeltaLine[] {
  const ops = parseDelta(content);
  const lines: DeltaLine[] = [];
  let current: Segment[] = [];
  let lineSeq = 0;
  const endLine = (block: Record<string, unknown>) => {
    lines.push({ id: lineSeq++, segments: current, block });
    current = [];
  };
  for (const op of ops) {
    const attrs = op.attributes !== null && typeof op.attributes === "object" ? op.attributes : {};
    if (typeof op.insert === "string") {
      const parts = op.insert.split("\n");
      parts.forEach((part, i) => {
        if (i > 0) endLine(attrs);
        if (part) current.push({ text: part, attrs });
      });
    } else if (op.insert !== null && typeof op.insert === "object") {
      current.push({ embed: op.insert as Record<string, unknown>, attrs });
    }
  }
  if (current.length > 0) lines.push({ id: lineSeq++, segments: current, block: {} });
  return lines;
}

function renderSegment(segment: Segment, key: number): ReactNode {
  if (segment.embed) {
    const src = typeof segment.embed.image === "string" ? segment.embed.image : "";
    if (!src || !isAllowedUrl(src)) return null;
    return (
      // biome-ignore lint/performance/noImgElement: the note's own attachment image
      <img key={key} src={src} alt="" className="max-h-40 rounded-field" loading="lazy" />
    );
  }
  const a = segment.attrs;
  let node: ReactNode = segment.text ?? "";
  if (a.code) {
    node = <code className="rounded bg-base-200 px-1 py-0.5 font-mono text-[0.85em]">{node}</code>;
  }
  if (a.strike) node = <s>{node}</s>;
  if (a.underline) node = <u>{node}</u>;
  if (a.italic) node = <em>{node}</em>;
  if (a.bold) node = <strong>{node}</strong>;
  if (typeof a.highlight === "string" && a.highlight) {
    node = (
      <mark style={{ backgroundColor: a.highlight }} className="rounded px-0.5">
        {node}
      </mark>
    );
  } else if (a.highlight) {
    node = <mark className="rounded bg-warning px-0.5 text-warning-content">{node}</mark>;
  }
  if (typeof a.link === "string" && isAllowedUrl(a.link)) {
    node = (
      <a href={a.link} target="_blank" rel="noopener noreferrer" className="link widget-no-drag">
        {node}
      </a>
    );
  }
  return <span key={key}>{node}</span>;
}

function renderLines(lines: DeltaLine[]): ReactNode[] {
  const out: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const list = typeof line.block.list === "string" ? line.block.list : "";
    if (list === "bullet" || list === "ordered" || list === "checked" || list === "unchecked") {
      const kind = list;
      const items: DeltaLine[] = [];
      while (i < lines.length && lines[i].block.list === kind) {
        items.push(lines[i]);
        i++;
      }
      const content = items.map((item) => {
        const indent = typeof item.block.indent === "number" ? item.block.indent : 0;
        return (
          <li key={item.id} style={indent > 0 ? { marginLeft: `${indent * 16}px` } : undefined}>
            {(kind === "checked" || kind === "unchecked") && (
              <input
                type="checkbox"
                readOnly
                checked={kind === "checked"}
                className="checkbox checkbox-xs mr-1.5 align-middle"
              />
            )}
            {item.segments.map((s, si) => renderSegment(s, si))}
          </li>
        );
      });
      out.push(
        kind === "ordered" ? (
          <ol key={out.length} className="list-decimal pl-5">
            {content}
          </ol>
        ) : kind === "bullet" ? (
          <ul key={out.length} className="list-disc pl-5">
            {content}
          </ul>
        ) : (
          <ul key={out.length} className="list-none">
            {content}
          </ul>
        ),
      );
      continue;
    }
    if (line.block["code-block"]) {
      const texts: string[] = [];
      while (i < lines.length && lines[i].block["code-block"]) {
        texts.push(lines[i].segments.map((s) => s.text ?? "").join(""));
        i++;
      }
      out.push(
        <pre
          key={out.length}
          className="overflow-x-auto rounded-field bg-base-200 p-2 font-mono text-[0.85em]"
        >
          {texts.join("\n")}
        </pre>,
      );
      continue;
    }
    const content = line.segments.map((s, si) => renderSegment(s, si));
    const header = typeof line.block.header === "number" ? line.block.header : 0;
    if (header === 1) {
      out.push(
        <h3 key={out.length} className="font-semibold text-lg">
          {content}
        </h3>,
      );
    } else if (header === 2) {
      out.push(
        <h4 key={out.length} className="font-semibold text-base">
          {content}
        </h4>,
      );
    } else if (header >= 3) {
      out.push(
        <h5 key={out.length} className="font-semibold text-sm">
          {content}
        </h5>,
      );
    } else if (line.block.blockquote) {
      out.push(
        <blockquote key={out.length} className="border-base-300 border-l-2 pl-2 italic">
          {content}
        </blockquote>,
      );
    } else {
      out.push(<p key={out.length}>{content.length > 0 ? content : <br />}</p>);
    }
    i++;
  }
  return out;
}

/** Renders one Anchor note's Delta content to React nodes (no raw HTML ever). */
export function AnchorDeltaView({ content }: { content: string }) {
  const lines = deltaLines(content);
  if (lines.length === 0) return null;
  return <div className="flex flex-col gap-1 text-sm">{renderLines(lines)}</div>;
}

// ── Display widget ───────────────────────────────────────────────────────────────────────────

interface AnchorNoteView {
  id: string;
  title: string;
  content: string;
  updatedAt: string;
}

function configString(config: Record<string, unknown>, key: string): string {
  const value = config[key];
  return typeof value === "string" ? value : "";
}

export function NoteWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const customTitle = configString(config, "title").trim();
  const showTitle = config.showTitle !== false;
  const connectionId = configString(config, "connectionId");
  const noteId = configString(config, "noteId");

  const [note, setNote] = useState<AnchorNoteView | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!connectionId || !noteId) return;
    try {
      const res = await fetch(
        `/api/anchor?connectionId=${encodeURIComponent(connectionId)}&noteId=${encodeURIComponent(noteId)}`,
      );
      const data = (await res.json()) as { note?: AnchorNoteView; message?: string };
      if (!res.ok) throw new Error(data.message ?? "error");
      setNote(data.note ?? null);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [connectionId, noteId]);

  useEffect(() => {
    if (!connectionId || !noteId) return;
    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    return () => window.clearInterval(timer);
  }, [connectionId, noteId, load]);

  const title = customTitle || note?.title?.trim() || t("widgetType.note");
  const caption = (
    <WidgetCaption
      icon={<StickyNote className="size-4" />}
      title={title}
      showTitle={showTitle}
      onRefresh={() => void load()}
    />
  );

  if (!connectionId) {
    return (
      <div className="flex h-full min-h-0 flex-col gap-1.5">
        {caption}
        <p className="flex flex-1 items-center justify-center px-2 text-center text-sm text-base-content/60">
          {t("anchor.noConnection")}
        </p>
      </div>
    );
  }
  if (!noteId) {
    return (
      <div className="flex h-full min-h-0 flex-col gap-1.5">
        {caption}
        <p className="flex flex-1 items-center justify-center px-2 text-center text-sm text-base-content/60">
          {t("anchor.pickNote")}
        </p>
      </div>
    );
  }
  if (error && !note) {
    return (
      <div className="flex h-full min-h-0 flex-col gap-1.5">
        {caption}
        <p className="flex flex-1 items-center justify-center px-2 text-center text-sm text-error">
          {error}
        </p>
      </div>
    );
  }
  if (!note) {
    return (
      <div className="flex h-full min-h-0 flex-col gap-1.5">
        {caption}
        <WidgetSkeleton rows={4} />
      </div>
    );
  }
  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      {caption}
      <div className="min-h-0 flex-1 overflow-auto pr-0.5">
        {note.content.trim() ? (
          <AnchorDeltaView content={note.content} />
        ) : (
          <p className="px-1 text-sm text-base-content/50">{t("anchor.empty")}</p>
        )}
      </div>
    </div>
  );
}

// ── Create widget ────────────────────────────────────────────────────────────────────────────

export function NoteAddWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const customTitle = configString(config, "title").trim();
  const showTitle = config.showTitle !== false;
  const connectionId = configString(config, "connectionId");

  const [heading, setHeading] = useState("");
  const [body, setBody] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  const title = customTitle || t("widgetType.note-add");
  const caption = (
    <WidgetCaption icon={<PenLine className="size-4" />} title={title} showTitle={showTitle} />
  );

  if (!connectionId) {
    return (
      <div className="flex h-full min-h-0 flex-col gap-1.5">
        {caption}
        <p className="flex flex-1 items-center justify-center px-2 text-center text-sm text-base-content/60">
          {t("anchor.noConnection")}
        </p>
      </div>
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (state === "sending") return;
    setState("sending");
    setError(null);
    try {
      const res = await fetch("/api/anchor", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ connectionId, title: heading, text: body }),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) throw new Error(data.message ?? "error");
      setHeading("");
      setBody("");
      setState("done");
    } catch (err) {
      setError((err as Error).message);
      setState("error");
    }
  }

  return (
    <form onSubmit={submit} className="flex h-full min-h-0 flex-col gap-1.5">
      {caption}
      <input
        className="input input-sm w-full"
        value={heading}
        onChange={(e) => {
          setHeading(e.target.value);
          if (state === "done") setState("idle");
        }}
        placeholder={t("noteAdd.titlePlaceholder")}
        aria-label={t("noteAdd.titlePlaceholder")}
      />
      <textarea
        className="textarea min-h-0 w-full flex-1"
        value={body}
        onChange={(e) => {
          setBody(e.target.value);
          if (state === "done") setState("idle");
        }}
        placeholder={t("noteAdd.bodyPlaceholder")}
        aria-label={t("noteAdd.bodyPlaceholder")}
      />
      {state === "done" && <p className="px-1 text-success text-xs">{t("noteAdd.created")}</p>}
      {state === "error" && error && <p className="px-1 text-error text-xs">{error}</p>}
      <button
        type="submit"
        className="btn btn-primary btn-sm mt-auto"
        disabled={state === "sending" || (!heading.trim() && !body.trim())}
      >
        <PenLine className="size-4" />
        {state === "sending" ? t("noteAdd.creating") : t("noteAdd.create")}
      </button>
    </form>
  );
}
