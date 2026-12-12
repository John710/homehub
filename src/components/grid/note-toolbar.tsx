"use client";

/**
 * HomeHub — the markdown toolbar of the note widget's editor.
 *
 * Buttons wrap the textarea selection (or the touched lines) in the light markdown the
 * note renderer understands — bold/italic/underline/strike, coloured highlight, headings,
 * lists, checklist, quote, code, link and image — plus an undo/redo history over both
 * toolbar edits and typing. Operates purely through the textarea and the form value.
 */

import {
  Bold,
  ChevronDown,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListOrdered,
  ListTodo,
  Palette,
  Quote,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
  Upload,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Tooltip } from "@/components/tooltip";
import { useDismissable } from "@/lib/use-dismissable";

interface HistoryEntry {
  value: string;
  start: number;
  end: number;
}

const HIGHLIGHT_COLORS = [
  { id: "yellow", swatch: "bg-warning" },
  { id: "green", swatch: "bg-success" },
  { id: "pink", swatch: "bg-error" },
  { id: "blue", swatch: "bg-info" },
  { id: "violet", swatch: "bg-secondary" },
  { id: "mint", swatch: "bg-emerald-300" },
  { id: "gray", swatch: "bg-neutral" },
] as const;

function ToolButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <Tooltip label={label}>
      <button
        type="button"
        className="btn btn-ghost btn-sm btn-square"
        disabled={disabled}
        onClick={onClick}
        aria-label={label}
      >
        {children}
      </button>
    </Tooltip>
  );
}

export function MarkdownToolbar({
  getTextarea,
  value,
  onChange,
}: {
  getTextarea: () => HTMLTextAreaElement | null;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations();
  const highlightMenu = useDismissable<HTMLDivElement>();
  const textColorMenu = useDismissable<HTMLDivElement>();
  const imageMenu = useDismissable<HTMLDivElement>();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(false);
  const currentValueRef = useRef(value);
  currentValueRef.current = value;
  const pastRef = useRef<HistoryEntry[]>([]);
  const futureRef = useRef<HistoryEntry[]>([]);
  const applyingRef = useRef(false);
  const lastValueRef = useRef(value);
  const [, setVersion] = useState(0);

  // Typing also enters the history (the toolbar's own edits flag themselves as applied).
  useEffect(() => {
    if (applyingRef.current) {
      applyingRef.current = false;
      lastValueRef.current = value;
      return;
    }
    if (value !== lastValueRef.current) {
      pastRef.current.push({ value: lastValueRef.current, start: -1, end: -1 });
      if (pastRef.current.length > 100) pastRef.current.shift();
      futureRef.current = [];
      lastValueRef.current = value;
      setVersion((v) => v + 1);
    }
  }, [value]);

  function selection(): { start: number; end: number } {
    const ta = getTextarea();
    const start = ta?.selectionStart ?? currentValueRef.current.length;
    return { start, end: ta?.selectionEnd ?? start };
  }

  function commit(next: string, start: number, end: number) {
    const { start: selStart, end: selEnd } = selection();
    pastRef.current.push({ value: currentValueRef.current, start: selStart, end: selEnd });
    if (pastRef.current.length > 100) pastRef.current.shift();
    futureRef.current = [];
    applyingRef.current = true;
    currentValueRef.current = next;
    onChange(next);
    requestAnimationFrame(() => {
      const ta = getTextarea();
      ta?.focus();
      ta?.setSelectionRange(start, end);
    });
    setVersion((v) => v + 1);
  }

  function applyEntry(entry: HistoryEntry) {
    applyingRef.current = true;
    currentValueRef.current = entry.value;
    onChange(entry.value);
    requestAnimationFrame(() => {
      const ta = getTextarea();
      ta?.focus();
      if (entry.start >= 0) ta?.setSelectionRange(entry.start, entry.end);
    });
    setVersion((v) => v + 1);
  }

  function undo() {
    const prev = pastRef.current.pop();
    if (!prev) return;
    const { start, end } = selection();
    futureRef.current.push({ value, start, end });
    applyEntry(prev);
  }

  function redo() {
    const next = futureRef.current.pop();
    if (!next) return;
    const { start, end } = selection();
    pastRef.current.push({ value, start, end });
    applyEntry(next);
  }

  function wrap(prefix: string, suffix: string, placeholder: string) {
    const { start, end } = selection();
    const selected = value.slice(start, end);
    // Wrapped already: a second press unwraps.
    if (
      selected &&
      prefix &&
      value.slice(start - prefix.length, start) === prefix &&
      value.slice(end, end + suffix.length) === suffix
    ) {
      const next =
        value.slice(0, start - prefix.length) + selected + value.slice(end + suffix.length);
      commit(next, start - prefix.length, end - prefix.length);
      return;
    }
    const inner = selected || placeholder;
    const next = value.slice(0, start) + prefix + inner + suffix + value.slice(end);
    commit(next, start + prefix.length, start + prefix.length + inner.length);
  }

  /** Applies a per-line transform to every line the selection touches. */
  function transformLines(fn: (lines: string[]) => string[]) {
    const { start, end } = selection();
    const lineStart = start === 0 ? 0 : value.lastIndexOf("\n", start - 1) + 1;
    let lineEnd = value.indexOf("\n", end);
    if (lineEnd < 0) lineEnd = value.length;
    const block = value.slice(lineStart, lineEnd);
    const nextBlock = fn(block.split("\n")).join("\n");
    const next = value.slice(0, lineStart) + nextBlock + value.slice(lineEnd);
    commit(next, start, end + (nextBlock.length - block.length));
  }

  const stripListPrefix = (line: string) =>
    line.replace(/^(\s*)([-*]|\d+[.)])\s+(\[[ xX]\]\s+)?/, "$1");

  function heading(level: 1 | 2 | 3) {
    const prefix = `${"#".repeat(level)} `;
    transformLines((lines) =>
      lines.map((line) => (line.trim() ? prefix + line.replace(/^\s*#{1,3}\s+/, "") : line)),
    );
  }

  function list(kind: "bullet" | "ordered" | "task") {
    let index = 0;
    transformLines((lines) =>
      lines.map((line) => {
        if (!line.trim()) return line;
        const indent = line.match(/^\s*/)?.[0] ?? "";
        const rest = stripListPrefix(line).slice(indent.length);
        if (kind === "bullet") return `${indent}- ${rest}`;
        if (kind === "task") return `${indent}- [ ] ${rest}`;
        index += 1;
        return `${indent}${index}. ${rest}`;
      }),
    );
  }

  function indentLines() {
    transformLines((lines) => lines.map((line) => (line.trim() ? `  ${line}` : line)));
  }

  function outdentLines() {
    transformLines((lines) => lines.map((line) => line.replace(/^( {1,2}|\t)/, "")));
  }

  function quoteLines() {
    transformLines((lines) => {
      const nonEmpty = lines.filter((line) => line.trim());
      const allQuoted =
        nonEmpty.length > 0 && nonEmpty.every((line) => line.trimStart().startsWith("> "));
      return lines.map((line) => {
        if (!line.trim()) return line;
        return allQuoted ? line.replace(/^(\s*)> /, "$1") : `> ${line}`;
      });
    });
  }

  function code() {
    const { start, end } = selection();
    const selected = value.slice(start, end);
    if (selected.includes("\n") || !selected) {
      wrap("```\n", "\n```", t("noteToolbar.codePlaceholder"));
    } else {
      wrap("`", "`", t("noteToolbar.codePlaceholder"));
    }
  }

  async function uploadImage(file: File) {
    setUploading(true);
    setUploadError(false);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/uploads", { method: "POST", body: form });
      const data = (await res.json()) as { url?: string };
      if (!res.ok || !data.url) throw new Error("upload failed");
      const current = currentValueRef.current;
      const { start, end } = selection();
      const alt = current.slice(start, end) || t("noteToolbar.imageAlt");
      const inserted = `![${alt}](${data.url})`;
      const next = current.slice(0, start) + inserted + current.slice(end);
      commit(next, start + inserted.length, start + inserted.length);
    } catch {
      setUploadError(true);
    } finally {
      setUploading(false);
    }
  }

  function linkLike(kind: "link" | "image") {
    const { start, end } = selection();
    const selected = value.slice(start, end);
    const label =
      selected || (kind === "link" ? t("noteToolbar.linkText") : t("noteToolbar.imageAlt"));
    const inserted = kind === "link" ? `[${label}](https://)` : `![${label}](https://)`;
    const next = value.slice(0, start) + inserted + value.slice(end);
    const urlStart = start + inserted.length - "https://)".length;
    commit(next, urlStart, urlStart + "https://".length);
  }

  const textPlaceholder = t("noteToolbar.textPlaceholder");

  const divider = <span className="mx-1 h-4 w-px shrink-0 bg-base-300" aria-hidden />;

  return (
    <>
      <div className="flex flex-wrap items-center gap-0.5 rounded-box border border-base-300 bg-base-100 p-1">
        <ToolButton
          label={t("noteToolbar.undo")}
          onClick={undo}
          disabled={pastRef.current.length === 0}
        >
          <Undo2 className="size-4" />
        </ToolButton>
        <ToolButton
          label={t("noteToolbar.redo")}
          onClick={redo}
          disabled={futureRef.current.length === 0}
        >
          <Redo2 className="size-4" />
        </ToolButton>
        {divider}
        <ToolButton label={t("noteToolbar.bold")} onClick={() => wrap("**", "**", textPlaceholder)}>
          <Bold className="size-4" />
        </ToolButton>
        <ToolButton label={t("noteToolbar.italic")} onClick={() => wrap("*", "*", textPlaceholder)}>
          <Italic className="size-4" />
        </ToolButton>
        <ToolButton
          label={t("noteToolbar.underline")}
          onClick={() => wrap("<u>", "</u>", textPlaceholder)}
        >
          <Underline className="size-4" />
        </ToolButton>
        <ToolButton
          label={t("noteToolbar.strike")}
          onClick={() => wrap("~~", "~~", textPlaceholder)}
        >
          <Strikethrough className="size-4" />
        </ToolButton>
        <div ref={highlightMenu.ref} className="relative">
          <Tooltip label={t("noteToolbar.highlight")}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-expanded={highlightMenu.open}
              aria-label={t("noteToolbar.highlight")}
              onClick={highlightMenu.toggle}
            >
              <Highlighter className="size-4 text-warning" />
              <ChevronDown className="size-3 opacity-60" />
            </button>
          </Tooltip>
          {highlightMenu.open && (
            <ul className="menu absolute left-0 z-30 mt-1 w-40 rounded-box border border-base-300 bg-base-100 p-1 shadow-lg">
              {HIGHLIGHT_COLORS.map((color) => (
                <li key={color.id}>
                  <button
                    type="button"
                    className="flex items-center gap-2"
                    onClick={() => {
                      highlightMenu.close();
                      wrap(`<mark class="hl-${color.id}">`, "</mark>", textPlaceholder);
                    }}
                  >
                    <span className={`size-3.5 rounded-sm ${color.swatch}`} aria-hidden />
                    {t(`noteToolbar.hl${color.id[0].toUpperCase()}${color.id.slice(1)}`)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div ref={textColorMenu.ref} className="relative">
          <Tooltip label={t("noteToolbar.textColor")}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-expanded={textColorMenu.open}
              aria-label={t("noteToolbar.textColor")}
              onClick={textColorMenu.toggle}
            >
              <Palette className="size-4 text-error" />
              <ChevronDown className="size-3 opacity-60" />
            </button>
          </Tooltip>
          {textColorMenu.open && (
            <ul className="menu absolute left-0 z-30 mt-1 w-40 rounded-box border border-base-300 bg-base-100 p-1 shadow-lg">
              {HIGHLIGHT_COLORS.map((color) => (
                <li key={color.id}>
                  <button
                    type="button"
                    className="flex items-center gap-2"
                    onClick={() => {
                      textColorMenu.close();
                      wrap(`<span class="tc-${color.id}">`, "</span>", textPlaceholder);
                    }}
                  >
                    <span className={`size-3.5 rounded-sm ${color.swatch}`} aria-hidden />
                    {t(`noteToolbar.hl${color.id[0].toUpperCase()}${color.id.slice(1)}`)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {/* Structured break: inline formatting on the first row, block formatting below. */}
        <span className="h-0 basis-full" aria-hidden />
        <ToolButton label={t("noteToolbar.h1")} onClick={() => heading(1)}>
          <Heading1 className="size-4" />
        </ToolButton>
        <ToolButton label={t("noteToolbar.h2")} onClick={() => heading(2)}>
          <Heading2 className="size-4" />
        </ToolButton>
        <ToolButton label={t("noteToolbar.h3")} onClick={() => heading(3)}>
          <Heading3 className="size-4" />
        </ToolButton>
        {divider}
        <ToolButton label={t("noteToolbar.ul")} onClick={() => list("bullet")}>
          <List className="size-4" />
        </ToolButton>
        <ToolButton label={t("noteToolbar.ol")} onClick={() => list("ordered")}>
          <ListOrdered className="size-4" />
        </ToolButton>
        <ToolButton label={t("noteToolbar.checklist")} onClick={() => list("task")}>
          <ListTodo className="size-4" />
        </ToolButton>
        <ToolButton label={t("noteToolbar.indent")} onClick={indentLines}>
          <IndentIncrease className="size-4" />
        </ToolButton>
        <ToolButton label={t("noteToolbar.outdent")} onClick={outdentLines}>
          <IndentDecrease className="size-4" />
        </ToolButton>
        {divider}
        <ToolButton label={t("noteToolbar.quote")} onClick={quoteLines}>
          <Quote className="size-4" />
        </ToolButton>
        <ToolButton label={t("noteToolbar.code")} onClick={code}>
          <Code className="size-4" />
        </ToolButton>
        <ToolButton label={t("noteToolbar.link")} onClick={() => linkLike("link")}>
          <Link2 className="size-4" />
        </ToolButton>
        <div ref={imageMenu.ref} className="relative">
          <Tooltip label={t("noteToolbar.image")}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-expanded={imageMenu.open}
              aria-label={t("noteToolbar.image")}
              onClick={imageMenu.toggle}
            >
              <ImageIcon className="size-4" />
              <ChevronDown className="size-3 opacity-60" />
            </button>
          </Tooltip>
          {imageMenu.open && (
            <ul className="menu absolute right-0 z-30 mt-1 w-52 rounded-box border border-base-300 bg-base-100 p-1 shadow-lg">
              <li>
                <button
                  type="button"
                  className="flex items-center gap-2"
                  onClick={() => {
                    imageMenu.close();
                    linkLike("image");
                  }}
                >
                  <Link2 className="size-4 shrink-0" />
                  {t("noteToolbar.imageFromLink")}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="flex items-center gap-2"
                  disabled={uploading}
                  onClick={() => {
                    imageMenu.close();
                    fileRef.current?.click();
                  }}
                >
                  <Upload className="size-4 shrink-0" />
                  {t("noteToolbar.imageUpload")}
                </button>
              </li>
            </ul>
          )}
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void uploadImage(file);
        }}
      />
      {uploadError && (
        <p role="alert" className="text-error text-xs">
          {t("noteToolbar.imageUploadFailed")}
        </p>
      )}
    </>
  );
}
