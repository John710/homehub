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

import { Check, Code, Music2, PenLine, Plane, ShoppingBasket, StickyNote } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  type CSSProperties,
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { AnchorAttachments, uploadAnchorAttachment } from "@/components/anchor-attachments";
import { AnchorEditor } from "@/components/anchor-editor";
import { ANCHOR_ATTACHMENT_MAX_BYTES } from "@/lib/anchor-attachments";
import { anchorDrafts, createSaveQueue } from "@/lib/anchor-drafts";
import {
  type AnchorNoteBackground,
  anchorNoteBackgrounds,
  highlightColors,
} from "@/lib/anchor-formats";
import { useServiceData } from "@/lib/use-service-data";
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
  return (
    /^https?:\/\//i.test(href) ||
    (href.startsWith("/") && !href.startsWith("//") && !href.includes("\\"))
  );
}

function parseDelta(content: string): DeltaOp[] {
  try {
    const parsed = JSON.parse(content) as unknown;
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      const ops = (parsed as { ops?: unknown }).ops;
      if (Array.isArray(ops))
        return ops.filter((op) => op && typeof op === "object" && !Array.isArray(op)) as DeltaOp[];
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
      <mark
        style={{ backgroundColor: highlightColors[a.highlight] ?? a.highlight }}
        className="hh-anchor-mark rounded px-0.5"
      >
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
  background?: AnchorNoteBackground;
}

function AnchorNotePattern({ background }: { background: AnchorNoteBackground }) {
  const patternId = useId();
  if (!background.startsWith("pattern_")) return null;

  const motifs: Record<string, ReactNode> = {
    pattern_dots: <circle cx="12" cy="12" r="1.5" fill="currentColor" />,
    pattern_grid: <path d="M.5 0v24M0 .5h24" stroke="currentColor" />,
    pattern_lines: <path d="M0 23.5h24" stroke="currentColor" />,
    pattern_waves: <path d="M0 12q6-6 12 0t12 0" fill="none" stroke="currentColor" />,
    pattern_groceries: <ShoppingBasket x={11} y={11} size={16} />,
    pattern_music: <Music2 x={11} y={11} size={16} />,
    pattern_travel: <Plane x={11} y={11} size={16} />,
    pattern_code: <Code x={11} y={11} size={16} />,
  };
  const tileSize = ["pattern_dots", "pattern_grid", "pattern_lines", "pattern_waves"].includes(
    background,
  )
    ? 24
    : 38;

  return (
    <svg
      className="pointer-events-none absolute inset-0 -z-10 size-full text-base-content/[0.09]"
      aria-hidden="true"
    >
      <defs>
        <pattern id={patternId} width={tileSize} height={tileSize} patternUnits="userSpaceOnUse">
          {motifs[background]}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patternId})`} />
    </svg>
  );
}

function configString(config: Record<string, unknown>, key: string): string {
  const value = config[key];
  return typeof value === "string" ? value : "";
}

/** Switching a connection remounts its editor and cancels its pending reads. */
export function NoteWidget({ config }: { config: Record<string, unknown> }) {
  return (
    <NoteDisplay
      key={`${configString(config, "connectionId")}:${configString(config, "noteId")}`}
      config={config}
    />
  );
}

function NoteDisplay({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const connectionId = configString(config, "connectionId");
  const noteId = configString(config, "noteId");
  const draftKey = `${connectionId}:${noteId}`;
  const [editing, setEditing] = useState(false);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [attachmentVersion, setAttachmentVersion] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const queue = useRef<ReturnType<typeof createSaveQueue> | null>(
    anchorDrafts.get(draftKey) ?? null,
  );
  const initialContent = useRef<string | null>(queue.current?.content ?? null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  const { data, error, load, setData } = useServiceData<{ note?: AnchorNoteView }>(
    connectionId && noteId
      ? `/api/anchor?connectionId=${encodeURIComponent(connectionId)}&noteId=${encodeURIComponent(noteId)}`
      : null,
    30_000,
    editing && initialContent.current !== null,
  );
  const note = data?.note;
  useEffect(() => {
    if (note && initialContent.current !== null && queue.current?.dirty) setEditing(true);
  }, [note]);

  function ensureQueue(content: string) {
    if (!queue.current) {
      queue.current = createSaveQueue(content, async (snapshot) => {
        const res = await fetch("/api/anchor", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ connectionId, noteId, content: snapshot }),
          keepalive: snapshot.length < 50_000,
        });
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        if (!res.ok) throw new Error(body.message ?? "error");
      });
    }
    return queue.current;
  }
  async function flush() {
    const current = queue.current;
    if (!current) return true;
    if (timer.current) clearTimeout(timer.current);
    if (mounted.current) setSaveState("saving");
    const ok = await current.flush();
    if (ok && !current.dirty && anchorDrafts.get(draftKey) === current)
      anchorDrafts.delete(draftKey);
    if (mounted.current) {
      setSaveState(ok ? "saved" : "error");
      setSaveError(ok ? null : (current.error?.message ?? t("anchor.saveFailed")));
      if (ok) {
        setSavedAt(Date.now());
        setData((previous) =>
          previous?.note ? { note: { ...previous.note, content: current.content } } : previous,
        );
      }
    }
    return ok;
  }
  // Flush the queue captured for this note, even if a different note replaces the widget.
  // biome-ignore lint/correctness/useExhaustiveDependencies: cleanup belongs to this keyed note instance
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
      const current = queue.current;
      if (current?.dirty) {
        anchorDrafts.set(draftKey, current);
        void current.flush().then((ok) => {
          if (ok && !current.dirty && anchorDrafts.get(draftKey) === current)
            anchorDrafts.delete(draftKey);
        });
      }
    };
  }, []);

  function changed(content: string) {
    const current = ensureQueue(initialContent.current ?? note?.content ?? "");
    current.update(content);
    anchorDrafts.set(draftKey, current);
    if (timer.current) clearTimeout(timer.current);
    setSaveState("saving");
    timer.current = setTimeout(() => void flush(), 800);
  }
  async function toggleEditing() {
    if (editing) {
      if (!(await flush())) return;
      setEditing(false);
      initialContent.current = null;
    } else if (note) {
      if (!queue.current?.dirty) queue.current = null;
      initialContent.current = queue.current?.dirty ? queue.current.content : note.content;
      ensureQueue(note.content);
      setBlocked(false);
      setSaveError(null);
      setEditing(true);
    }
  }
  const title = configString(config, "title").trim() || t("widgetType.note");
  const showTitle = config.showTitle !== false;
  const caption = (
    <WidgetCaption
      icon={<StickyNote className="size-4" />}
      title={title}
      showTitle={showTitle}
      onRefresh={() => void load()}
    />
  );
  if (!connectionId || !noteId)
    return (
      <div className="flex h-full flex-col gap-1.5">
        {caption}
        <p className="m-auto px-2 text-center text-sm text-base-content/60">
          {t(!connectionId ? "anchor.noConnection" : "anchor.pickNote")}
        </p>
      </div>
    );
  if (!note)
    return (
      <div className="flex h-full flex-col gap-1.5">
        {caption}
        {error ? <p className="m-auto text-error text-sm">{error}</p> : <WidgetSkeleton rows={4} />}
      </div>
    );
  const palette = note.background ? anchorNoteBackgrounds[note.background] : undefined;
  const backgroundStyle = palette
    ? ({ "--anchor-note-light": palette[0], "--anchor-note-dark": palette[1] } as CSSProperties)
    : undefined;
  return (
    <div className="group/note relative flex h-full min-h-0 flex-col gap-1.5">
      {caption}
      <button
        type="button"
        className={`widget-no-drag btn btn-ghost btn-xs absolute z-10 rounded-full bg-base-100/90 opacity-75 transition-opacity hover:opacity-100 focus-visible:opacity-100 ${showTitle ? "end-7 top-0" : editing ? "end-3 bottom-1" : "end-2 top-1"} ${editing ? "" : "pointer-fine:pointer-events-none pointer-fine:opacity-0 pointer-fine:group-hover/note:pointer-events-auto pointer-fine:group-hover/note:opacity-100 pointer-fine:focus-visible:pointer-events-auto pointer-fine:focus-visible:opacity-100"}`}
        aria-label={t(editing ? "anchor.doneEditing" : "anchor.editNote")}
        aria-pressed={editing}
        onClick={() => void toggleEditing()}
      >
        {editing ? <Check className="size-3.5" /> : <PenLine className="size-3.5" />}
      </button>
      <article
        className="hh-note-sheet relative isolate flex min-h-0 flex-1 flex-col overflow-hidden rounded-box border border-base-content/10"
        style={backgroundStyle}
        data-note-background={note.background}
      >
        {note.background && <AnchorNotePattern background={note.background} />}
        {editing ? (
          <div className="flex min-h-0 flex-1 flex-col gap-1">
            {note.title.trim() && (
              <h3
                className="line-clamp-2 shrink-0 break-words px-4 pe-10 pt-3 font-semibold text-base leading-tight"
                title={note.title}
              >
                {note.title}
              </h3>
            )}
            <AnchorEditor
              initialContent={initialContent.current ?? note.content}
              onChange={changed}
              disabled={blocked}
              onError={(message) => {
                setBlocked(true);
                setSaveError(message);
                setSaveState("error");
              }}
              onAttachment={(file) => {
                if (file.size > ANCHOR_ATTACHMENT_MAX_BYTES) {
                  setSaveError(t("anchor.attachmentTooLarge"));
                  return;
                }
                void uploadAnchorAttachment(connectionId, noteId, file)
                  .then(() => setAttachmentVersion((v) => v + 1))
                  .catch((reason: Error) => setSaveError(reason.message));
              }}
            />
            <p role="status" className="px-4 pt-0.5 text-[10px] text-base-content/60">
              {saveError ||
                (saveState === "saving"
                  ? t("anchor.saving")
                  : savedAt
                    ? `${t("anchor.saved")} ${new Date(savedAt).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}`
                    : "")}
            </p>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-auto px-4 pb-3 pt-2">
            {note.title.trim() && (
              <h3 className="mb-2 break-words pe-7 font-semibold text-base leading-tight">
                {note.title}
              </h3>
            )}
            <AnchorDeltaView content={note.content} />
          </div>
        )}
      </article>
      {(error || (!editing && saveError)) && (
        <p className="text-error text-xs">{error || saveError}</p>
      )}
      <AnchorAttachments connectionId={connectionId} noteId={noteId} version={attachmentVersion} />
    </div>
  );
}

export function NoteAddWidget({ config }: { config: Record<string, unknown> }) {
  return <NoteCreate key={configString(config, "connectionId")} config={config} />;
}

function NoteCreate({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const connectionId = configString(config, "connectionId");
  const [heading, setHeading] = useState("");
  const [hasContent, setHasContent] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [editorVersion, setEditorVersion] = useState(0);
  const [files, setFiles] = useState<File[]>([]);
  const content = useRef('{"ops":[{"insert":"\\n"}]}');
  const sentNoteId = useRef<string | null>(null);
  const mounted = useRef(true);
  const busy = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (state !== "done") return;
    const timer = window.setTimeout(() => setState("idle"), 4000);
    return () => window.clearTimeout(timer);
  }, [state]);
  const title = configString(config, "title").trim() || t("widgetType.note-add");
  const caption = (
    <WidgetCaption
      icon={<PenLine className="size-4" />}
      title={title}
      showTitle={config.showTitle !== false}
    />
  );
  if (!connectionId)
    return (
      <div className="flex h-full flex-col gap-1.5">
        {caption}
        <p className="m-auto text-sm text-base-content/60">{t("anchor.noConnection")}</p>
      </div>
    );

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current || blocked) return;
    busy.current = true;
    setState("sending");
    setError(null);
    try {
      if (!sentNoteId.current) {
        const res = await fetch("/api/anchor", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ connectionId, title: heading, content: content.current }),
        });
        const body = (await res.json().catch(() => ({}))) as {
          note?: { id: string };
          message?: string;
        };
        if (!res.ok || !body.note?.id) throw new Error(body.message ?? "error");
        sentNoteId.current = body.note.id;
      }
      // A retry after attachment failure continues the same note, never creates a duplicate.
      for (const file of files) {
        await uploadAnchorAttachment(connectionId, sentNoteId.current, file);
        if (mounted.current) setFiles((current) => current.filter((entry) => entry !== file));
      }
      if (!mounted.current) return;
      sentNoteId.current = null;
      setHeading("");
      content.current = JSON.stringify({ ops: [{ insert: "\n" }] });
      setHasContent(false);
      setEditorVersion((v) => v + 1);
      setState("done");
    } catch (reason) {
      if (mounted.current) {
        setError((reason as Error).message);
        setState("error");
      }
    } finally {
      busy.current = false;
    }
  }
  const locked = state === "sending" || sentNoteId.current !== null;
  return (
    <form onSubmit={submit} className="flex h-full min-h-0 flex-col gap-1.5">
      {caption}
      <input
        className="input input-md w-full font-medium"
        value={heading}
        disabled={locked}
        onChange={(e) => {
          setHeading(e.target.value);
          if (state === "done") setState("idle");
        }}
        placeholder={t("noteAdd.titlePlaceholder")}
        aria-label={t("noteAdd.titlePlaceholder")}
      />
      <AnchorEditor
        key={editorVersion}
        initialContent={content.current}
        disabled={locked || blocked}
        onChange={(value, present) => {
          content.current = value;
          setHasContent(present);
        }}
        onError={(message) => {
          setBlocked(true);
          setError(message);
          setState("error");
        }}
        onAttachment={(file) => {
          if (file.size > ANCHOR_ATTACHMENT_MAX_BYTES) {
            setError(t("anchor.attachmentTooLarge"));
            setState("error");
            return;
          }
          setFiles((current) =>
            current.some(
              (entry) =>
                entry.name === file.name &&
                entry.size === file.size &&
                entry.lastModified === file.lastModified,
            )
              ? current
              : [...current, file],
          );
        }}
      />
      {files.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {files.map((file) => (
            <button
              key={`${file.name}:${file.size}:${file.lastModified}`}
              type="button"
              disabled={locked}
              className="btn btn-ghost btn-xs"
              onClick={() => setFiles((current) => current.filter((entry) => entry !== file))}
            >
              {file.name} ×
            </button>
          ))}
        </div>
      )}
      {state === "done" && (
        <p role="status" className="px-1 text-success text-xs">
          {t("noteAdd.created")}
        </p>
      )}
      {error && (
        <p role="alert" className="px-1 text-error text-xs">
          {error}
        </p>
      )}
      <button
        type="submit"
        className="btn btn-primary btn-sm mt-auto"
        disabled={
          state === "sending" ||
          blocked ||
          (!heading.trim() && !hasContent && files.length === 0 && !sentNoteId.current)
        }
      >
        <PenLine className="size-4" />
        {t(state === "sending" ? "noteAdd.creating" : "noteAdd.create")}
      </button>
    </form>
  );
}
