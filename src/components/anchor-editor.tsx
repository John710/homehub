"use client";

/** One lazy Quill editor shared by Anchor display and create widgets. */
import { ImagePlus, Redo2, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type Quill from "quill";
import { useEffect, useRef } from "react";
import { Tooltip } from "@/components/tooltip";
import { editorDelta, highlightColors, registerAnchorFormats } from "@/lib/anchor-formats";

export function AnchorEditor({
  initialContent,
  onChange,
  onError,
  onAttachment,
  disabled = false,
}: {
  initialContent: string;
  onChange: (content: string, hasContent: boolean) => void;
  onError: (message: string) => void;
  onAttachment: (file: File) => void;
  disabled?: boolean;
}) {
  const t = useTranslations();
  const host = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const editor = useRef<Quill | null>(null);
  const latest = useRef({ onChange, onError, disabled });
  latest.current = { onChange, onError, disabled };
  const initial = useRef(initialContent);
  const placeholder = t("noteAdd.bodyPlaceholder");
  const unsupported = t("anchor.unsupportedContent");
  const messages = useRef({ placeholder, unsupported });
  messages.current = { placeholder, unsupported };
  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    void (async () => {
      const { default: QuillClass } = await import("quill");
      await import("quill/dist/quill.snow.css");
      if (disposed || !host.current) return;
      registerAnchorFormats(QuillClass);
      const delta = editorDelta(initial.current, QuillClass);
      const instance: Quill = new QuillClass(host.current, {
        theme: "snow",
        placeholder: messages.current.placeholder,
        modules: {
          toolbar: {
            container: toolbar.current,
            handlers: {
              undo: () => instance.history.undo(),
              redo: () => instance.history.redo(),
              "code-block": (value: boolean) =>
                instance.format("code-block", value ? "plain" : false, "user"),
            },
          },
          history: { userOnly: true },
        },
      });
      editor.current = instance;
      let changed: (() => void) | null = null;
      cleanup = () => {
        if (changed) instance.off("text-change", changed);
        instance.disable();
        instance.scroll.observer.disconnect();
      };
      instance.setContents(delta, "silent");
      // Unsupported attributes or embeds must never be silently removed on save.
      if (delta.diff(instance.getContents()).ops.length) {
        instance.enable(false);
        throw new Error("unsupported");
      }
      instance.history.clear();
      instance.enable(!latest.current.disabled);
      changed = () => {
        const content = instance.getContents();
        const hasContent = content.ops.some((op) =>
          typeof op.insert === "string" ? op.insert.trim() : op.insert,
        );
        latest.current.onChange(JSON.stringify(content), Boolean(hasContent));
      };
      instance.on("text-change", changed);
    })().catch(() => {
      if (!disposed) latest.current.onError(messages.current.unsupported);
    });
    return () => {
      disposed = true;
      cleanup();
      editor.current = null;
    };
  }, []);
  useEffect(() => {
    if (editor.current) editor.current.root.dataset.placeholder = placeholder;
  }, [placeholder]);
  useEffect(() => {
    editor.current?.enable(!disabled);
  }, [disabled]);
  const button = (format: string, label: string, value?: string) => (
    <Tooltip key={`${format}:${value ?? ""}`} label={label}>
      <button
        type="button"
        className={`ql-${format}`}
        value={value}
        aria-label={label}
        disabled={disabled}
      />
    </Tooltip>
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={toolbar}
        className="flex flex-wrap rounded-t-box border border-base-300 bg-base-200/60"
      >
        <Tooltip label={t("anchor.tools.undo")}>
          <button
            type="button"
            className="ql-undo"
            aria-label={t("anchor.tools.undo")}
            disabled={disabled}
          >
            <Undo2 />
          </button>
        </Tooltip>
        <Tooltip label={t("anchor.tools.redo")}>
          <button
            type="button"
            className="ql-redo"
            aria-label={t("anchor.tools.redo")}
            disabled={disabled}
          >
            <Redo2 />
          </button>
        </Tooltip>
        {(["bold", "italic", "underline", "strike"] as const).map((format) =>
          button(format, t(`anchor.tools.${format}`)),
        )}
        <select
          className="ql-highlight"
          aria-label={t("anchor.tools.highlight")}
          disabled={disabled}
          defaultValue=""
        >
          <option value="">{t("anchor.tools.noHighlight")}</option>
          {Object.keys(highlightColors).map((color) => (
            <option key={color} value={color}>
              {t(`anchor.tools.${color}`)}
            </option>
          ))}
        </select>
        {[1, 2, 3].map((level) => button("header", `H${level}`, String(level)))}
        {button("list", t("anchor.tools.checklist"), "unchecked")}
        {button("list", t("anchor.tools.bullet"), "bullet")}
        {button("list", t("anchor.tools.ordered"), "ordered")}
        {button("indent", t("anchor.tools.outdent"), "-1")}
        {button("indent", t("anchor.tools.indent"), "+1")}
        {button("blockquote", t("anchor.tools.quote"))}
        {button("code-block", t("anchor.tools.code"))}
        {button("link", t("anchor.tools.link"))}
        <Tooltip label={t("anchor.tools.attachment")}>
          <button
            type="button"
            aria-label={t("anchor.tools.attachment")}
            disabled={disabled}
            onClick={() => fileInput.current?.click()}
          >
            <ImagePlus />
          </button>
        </Tooltip>
      </div>
      <input
        ref={fileInput}
        type="file"
        className="hidden"
        accept="image/png,image/jpeg,image/gif,image/webp"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onAttachment(file);
        }}
      />
      <div
        ref={host}
        className="hh-anchor-editor min-h-28 flex-1 overflow-auto rounded-b-box bg-base-100 [&_.ql-editor]:min-h-28"
      />
    </div>
  );
}
