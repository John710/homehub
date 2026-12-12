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

import { Check, PenLine, StickyNote } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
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

interface QuillLike {
  getContents: () => { ops?: unknown[] };
  setContents: (delta: unknown, source?: string) => void;
  on: (event: string, callback: () => void) => void;
  root: HTMLElement;
}

/** The shared Quill snow toolbar (bold…lists, quote, code, link) for both note widgets. */
function QuillToolbar({ toolbarRef }: { toolbarRef: React.RefObject<HTMLDivElement | null> }) {
  return (
    <div
      ref={toolbarRef}
      className="rounded-t-box border border-b-0 border-base-300 bg-base-200/60"
    >
      <button type="button" className="ql-bold" aria-label="Bold" />
      <button type="button" className="ql-italic" aria-label="Italic" />
      <button type="button" className="ql-underline" aria-label="Underline" />
      <button type="button" className="ql-strike" aria-label="Strikethrough" />
      <select className="ql-header" aria-label="Heading">
        <option value="1" />
        <option value="2" />
        <option value="3" />
        <option value="" />
      </select>
      <button type="button" className="ql-list" value="bullet" aria-label="Bullet list" />
      <button type="button" className="ql-list" value="ordered" aria-label="Numbered list" />
      <button type="button" className="ql-list" value="checked" aria-label="Checklist" />
      <button type="button" className="ql-blockquote" aria-label="Quote" />
      <button type="button" className="ql-code-block" aria-label="Code block" />
      <button type="button" className="ql-link" aria-label="Link" />
      <button type="button" className="ql-clean" aria-label="Clear formatting" />
    </div>
  );
}

export function NoteWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const customTitle = configString(config, "title").trim();
  const showTitle = config.showTitle !== false;
  const connectionId = configString(config, "connectionId");
  const noteId = configString(config, "noteId");

  const [note, setNote] = useState<AnchorNoteView | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Inline editing in the normal view (no widget settings involved), autosaved.
  const [editing, setEditing] = useState(false);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const quillRef = useRef<QuillLike | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const lastSavedRef = useRef<string>("");

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset when the picked note changes
  useEffect(() => {
    setEditing(false);
    lastSavedRef.current = "";
  }, [connectionId, noteId]);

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
    if (editing) return;
    const timer = window.setInterval(() => void load(), 30_000);
    return () => window.clearInterval(timer);
  }, [connectionId, noteId, load, editing]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-init only when entering edit mode for a note
  useEffect(() => {
    if (!editing || !note || quillRef.current) return;
    let cancelled = false;
    void (async () => {
      const { default: Quill } = await import("quill");
      await import("quill/dist/quill.snow.css");
      if (cancelled || !editorRef.current || quillRef.current) return;
      const quill = new Quill(editorRef.current, {
        theme: "snow",
        modules: { toolbar: toolbarRef.current ?? undefined },
        placeholder: t("anchor.empty"),
      }) as unknown as QuillLike;
      quillRef.current = quill;
      const initial = parseDelta(note.content);
      quill.setContents({ ops: initial.length ? initial : [{ insert: "\n" }] }, "api");
      lastSavedRef.current = JSON.stringify(quill.getContents());
      quill.on("text-change", () => scheduleSave());
    })();
    return () => {
      cancelled = true;
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
      quillRef.current = null;
    };
  }, [editing, note?.id]);

  function scheduleSave() {
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    setSaveState("saving");
    saveTimerRef.current = window.setTimeout(() => void flushSave(), 800);
  }

  async function flushSave() {
    const quill = quillRef.current;
    if (!quill) return;
    const content = JSON.stringify(quill.getContents());
    if (content === lastSavedRef.current) {
      setSaveState("saved");
      return;
    }
    try {
      const res = await fetch("/api/anchor", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ connectionId, noteId, content }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        note?: AnchorNoteView;
        message?: string;
      };
      if (!res.ok) throw new Error(data.message ?? "error");
      lastSavedRef.current = content;
      if (data.note) setNote(data.note);
      setSavedAt(Date.now());
      setSaveState("saved");
      setError(null);
    } catch (err) {
      setSaveState("error");
      setError((err as Error).message);
    }
  }

  async function toggleEditing() {
    if (editing) {
      await flushSave();
      setEditing(false);
    } else {
      setSaveState("saved");
      setEditing(true);
    }
  }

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
      <div className="flex items-center gap-1">
        <div className="min-w-0 flex-1">{caption}</div>
        <button
          type="button"
          className="btn btn-ghost btn-xs shrink-0"
          aria-label={editing ? t("anchor.doneEditing") : t("anchor.editNote")}
          aria-pressed={editing}
          onClick={() => void toggleEditing()}
        >
          {editing ? <Check className="size-3.5" /> : <PenLine className="size-3.5" />}
        </button>
      </div>
      {editing ? (
        <div className="flex min-h-0 flex-1 flex-col gap-1">
          <QuillToolbar toolbarRef={toolbarRef} />
          <div
            ref={editorRef}
            className="min-h-28 flex-1 rounded-b-box border border-base-300 bg-base-100 [&_.ql-container]:h-full [&_.ql-editor]:min-h-28"
          />
          <p className="px-1 text-[10px] text-base-content/50">
            {saveState === "saving"
              ? t("anchor.saving")
              : saveState === "error"
                ? (error ?? "")
                : savedAt
                  ? `${t("anchor.saved")} ${new Date(savedAt).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}`
                  : ""}
          </p>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto pr-0.5">
          {note.content.trim() ? (
            <AnchorDeltaView content={note.content} />
          ) : (
            <p className="px-1 text-sm text-base-content/50">{t("anchor.empty")}</p>
          )}
        </div>
      )}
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
  const [hasContent, setHasContent] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  // The success note fades on its own instead of hanging over the form.
  useEffect(() => {
    if (state !== "done") return;
    const timer = window.setTimeout(() => setState("idle"), 4000);
    return () => window.clearTimeout(timer);
  }, [state]);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const quillRef = useRef<QuillLike | null>(null);

  // The rich editor (Quill snow, loaded lazily) replaces the plain textarea: the same
  // formats Anchor itself offers, posted back as a Delta JSON content string.
  useEffect(() => {
    if (!connectionId || quillRef.current) return;
    let cancelled = false;
    void (async () => {
      const { default: Quill } = await import("quill");
      await import("quill/dist/quill.snow.css");
      if (cancelled || !editorRef.current || quillRef.current) return;
      const quill = new Quill(editorRef.current, {
        theme: "snow",
        modules: { toolbar: toolbarRef.current ?? undefined },
        placeholder: t("noteAdd.bodyPlaceholder"),
      }) as unknown as QuillLike;
      quillRef.current = quill;
      quill.on("text-change", () => {
        setHasContent(Boolean(quill.root.textContent?.trim()));
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [connectionId, t]);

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
    const delta = quillRef.current?.getContents();
    const content =
      delta && Array.isArray(delta.ops) && delta.ops.length > 0 ? JSON.stringify(delta) : "";
    try {
      const res = await fetch("/api/anchor", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ connectionId, title: heading, content }),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) throw new Error(data.message ?? "error");
      setHeading("");
      quillRef.current?.setContents({ ops: [{ insert: "\n" }] }, "api");
      setHasContent(false);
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
        className="input input-md w-full font-medium"
        value={heading}
        onChange={(e) => {
          setHeading(e.target.value);
          if (state === "done") setState("idle");
        }}
        placeholder={t("noteAdd.titlePlaceholder")}
        aria-label={t("noteAdd.titlePlaceholder")}
      />
      <div className="flex min-h-0 flex-1 flex-col">
        <QuillToolbar toolbarRef={toolbarRef} />
        <div
          ref={editorRef}
          className="min-h-28 flex-1 rounded-b-box border border-base-300 bg-base-100 [&_.ql-container]:h-full [&_.ql-editor]:min-h-28"
        />
      </div>
      {state === "done" && <p className="px-1 text-success text-xs">{t("noteAdd.created")}</p>}
      {state === "error" && error && <p className="px-1 text-error text-xs">{error}</p>}
      <button
        type="submit"
        className="btn btn-primary btn-sm mt-auto"
        disabled={state === "sending" || (!heading.trim() && !hasContent)}
      >
        <PenLine className="size-4" />
        {state === "sending" ? t("noteAdd.creating") : t("noteAdd.create")}
      </button>
    </form>
  );
}
