"use client";

/** One lazy Quill editor shared by Anchor display and create widgets. */
import {
  Bold,
  ChevronDown,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link,
  List,
  ListChecks,
  ListOrdered,
  Quote,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type Quill from "quill";
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { Modal } from "@/components/modal";
import { Tooltip } from "@/components/tooltip";
import { editorDelta, highlightColors, registerAnchorFormats } from "@/lib/anchor-formats";
import { useDismissable } from "@/lib/use-dismissable";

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
  const palette = useDismissable();
  const selection = useRef({ index: 0, length: 0 });
  const [formats, setFormats] = useState<Record<string, unknown>>({});
  const [history, setHistory] = useState({ undo: false, redo: false });
  const [highlight, setHighlight] = useState("yellow");
  const [link, setLink] = useState<string | null>(null);
  const [linkError, setLinkError] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const editor = useRef<Quill | null>(null);
  const latest = useRef({ onChange, onError, disabled });
  latest.current = { onChange, onError, disabled };
  const initial = useRef(initialContent);
  const placeholder = t("noteAdd.bodyPlaceholder");
  const unsupported = t("anchor.unsupportedContent");
  const messages = useRef({ placeholder, unsupported });
  messages.current = { placeholder, unsupported };
  // biome-ignore lint/correctness/useExhaustiveDependencies: updateControls only reads stable editor refs and state setters
  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    void (async () => {
      const { default: QuillClass } = await import("quill");
      await import("quill/dist/quill.snow.css");
      if (disposed || !host.current) return;
      registerAnchorFormats(QuillClass);
      const delta = editorDelta(initial.current, QuillClass);
      class AnchorQuill extends QuillClass {
        override getSemanticHTML(): never {
          // Anchor stores Delta JSON and has no HTML export.
          throw new Error("Anchor does not export HTML");
        }
      }
      const instance: Quill = new AnchorQuill(host.current, {
        theme: "snow",
        placeholder: messages.current.placeholder,
        modules: {
          toolbar: false,
          history: { userOnly: true },
        },
      });
      editor.current = instance;
      let changed: (() => void) | null = null;
      cleanup = () => {
        if (changed) instance.off("text-change", changed);
        instance.off("selection-change", selected);
        instance.disable();
        instance.scroll.observer.disconnect();
      };
      const selected = (range: { index: number; length: number } | null) => {
        if (range) selection.current = range;
        updateControls();
      };
      instance.setContents(delta, "silent");
      // Unsupported attributes or embeds must never be silently removed on save.
      if (delta.diff(instance.getContents()).ops.length) {
        instance.enable(false);
        throw new Error("unsupported");
      }
      instance.history.clear();
      updateControls();
      instance.on("selection-change", selected);
      instance.enable(!latest.current.disabled);
      changed = () => {
        const content = instance.getContents();
        const hasContent = content.ops.some((op) =>
          typeof op.insert === "string" ? op.insert.trim() : op.insert,
        );
        latest.current.onChange(JSON.stringify(content), Boolean(hasContent));
        updateControls();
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
  function updateControls() {
    const instance = editor.current;
    if (!instance) return;
    const next = instance.getFormat(selection.current.index, selection.current.length);
    setFormats((previous) => (JSON.stringify(previous) === JSON.stringify(next) ? previous : next));
    const undo = instance.history.stack.undo.length > 0;
    const redo = instance.history.stack.redo.length > 0;
    setHistory((previous) =>
      previous.undo === undo && previous.redo === redo ? previous : { undo, redo },
    );
  }
  function restoreSelection() {
    const instance = editor.current;
    if (!instance || disabled) return null;
    const current = instance.getSelection();
    if (current) selection.current = current;
    instance.focus({ preventScroll: true });
    instance.setSelection(selection.current.index, selection.current.length, "silent");
    return instance;
  }
  function apply(format: string, value: string | number | boolean = true, toggle = true) {
    const instance = restoreSelection();
    if (!instance) return;
    const current = instance.getFormat(selection.current.index, selection.current.length)[format];
    const matches =
      format === "list" && value === "unchecked"
        ? current === "checked" || current === "unchecked"
        : current === value;
    instance.history.cutoff();
    instance.format(format, toggle && matches ? false : value, "user");
    instance.history.cutoff();
    updateControls();
  }
  const tool = (
    name: string,
    icon: ReactNode,
    action: () => void,
    options: { active?: boolean; inactive?: boolean; format?: string; value?: string } = {},
  ) => {
    const label = name.startsWith("H") ? name : t(`anchor.tools.${name}`);
    return (
      <Tooltip key={name} label={label}>
        <button
          type="button"
          className={`hh-anchor-tool ${options.format ? `ql-${options.format}` : ""}`}
          value={options.value}
          aria-label={label}
          aria-pressed={options.active}
          disabled={disabled || options.inactive}
          onMouseDown={(event) => event.preventDefault()}
          onClick={action}
        >
          {icon}
        </button>
      </Tooltip>
    );
  };
  const separator = <hr className="hh-anchor-divider" aria-orientation="vertical" />;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1.5">
      <div ref={palette.ref} className="hh-anchor-toolbar">
        <div
          className="hh-anchor-toolbar-row"
          role="toolbar"
          aria-label={t("anchor.tools.toolbar")}
        >
          {tool(
            "undo",
            <Undo2 />,
            () => {
              const instance = restoreSelection();
              instance?.history.undo();
              updateControls();
            },
            { inactive: !history.undo },
          )}
          {tool(
            "redo",
            <Redo2 />,
            () => {
              const instance = restoreSelection();
              instance?.history.redo();
              updateControls();
            },
            { inactive: !history.redo },
          )}
          {separator}
          {tool("bold", <Bold />, () => apply("bold"), { active: Boolean(formats.bold) })}
          {tool("italic", <Italic />, () => apply("italic"), { active: Boolean(formats.italic) })}
          {tool("underline", <Underline />, () => apply("underline"), {
            active: Boolean(formats.underline),
          })}
          {tool("strike", <Strikethrough />, () => apply("strike"), {
            active: Boolean(formats.strike),
          })}
          <span className="hh-anchor-highlight">
            {tool(
              "highlight",
              <>
                <Highlighter />
                <span
                  className="hh-anchor-highlight-swatch"
                  style={{
                    background: highlightColors[highlight],
                    boxShadow: `inset 0 0 0 1px var(--hh-anchor-ink-${highlight})`,
                  }}
                />
              </>,
              () => apply("highlight", highlight),
              { active: Boolean(formats.highlight) },
            )}
            <button
              type="button"
              className="hh-anchor-tool hh-anchor-highlight-menu"
              aria-label={t("anchor.tools.highlightColors")}
              aria-expanded={palette.open}
              disabled={disabled}
              onMouseDown={(event) => event.preventDefault()}
              onClick={palette.toggle}
            >
              <ChevronDown />
            </button>
          </span>
          {separator}
          {tool("H1", <Heading1 />, () => apply("header", 1), { active: formats.header === 1 })}
          {tool("H2", <Heading2 />, () => apply("header", 2), { active: formats.header === 2 })}
          {tool("H3", <Heading3 />, () => apply("header", 3), { active: formats.header === 3 })}
          {separator}
          {tool("checklist", <ListChecks />, () => apply("list", "unchecked"), {
            active: formats.list === "unchecked" || formats.list === "checked",
            format: "list",
            value: "unchecked",
          })}
          {tool("bullet", <List />, () => apply("list", "bullet"), {
            active: formats.list === "bullet",
          })}
          {tool("ordered", <ListOrdered />, () => apply("list", "ordered"), {
            active: formats.list === "ordered",
          })}
          {tool("outdent", <IndentDecrease />, () => apply("indent", "-1", false))}
          {tool("indent", <IndentIncrease />, () => apply("indent", "+1", false))}
          {separator}
          {tool("quote", <Quote />, () => apply("blockquote"), {
            active: Boolean(formats.blockquote),
          })}
          {tool("code", <Code />, () => apply("code-block", "plain"), {
            active: Boolean(formats["code-block"]),
          })}
          {separator}
          {tool(
            "link",
            <Link />,
            () => {
              setLink(typeof formats.link === "string" ? formats.link : "");
              setLinkError(false);
            },
            { active: Boolean(formats.link) },
          )}
          {tool("attachment", <ImagePlus />, () => fileInput.current?.click())}
        </div>
        {palette.open && (
          <fieldset className="hh-anchor-palette" aria-label={t("anchor.tools.highlightColors")}>
            {Object.entries(highlightColors).map(([color, value]) => (
              <Tooltip key={color} label={t(`anchor.tools.${color}`)}>
                <button
                  type="button"
                  className="hh-anchor-color"
                  style={
                    {
                      "--hh-anchor-swatch-fill": value,
                      "--hh-anchor-swatch-ink": `var(--hh-anchor-ink-${color})`,
                    } as CSSProperties
                  }
                  aria-label={t(`anchor.tools.${color}`)}
                  aria-pressed={formats.highlight === color}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    setHighlight(color);
                    apply("highlight", color);
                    palette.close();
                  }}
                />
              </Tooltip>
            ))}
          </fieldset>
        )}
      </div>
      {link !== null && (
        <Modal title={t("anchor.tools.link")} onClose={() => setLink(null)}>
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              const url = link.trim();
              if (url && !/^https?:\/\//i.test(url)) {
                setLinkError(true);
                return;
              }
              apply("link", url || false, false);
              setLink(null);
            }}
          >
            <input
              className="input w-full"
              type="url"
              value={link}
              aria-label={t("anchor.tools.link")}
              placeholder="https://"
              onChange={(event) => {
                setLink(event.target.value);
                setLinkError(false);
              }}
            />
            {linkError && <p className="text-error text-sm">{t("anchor.tools.invalidLink")}</p>}
            <div className="flex justify-end gap-2">
              <button className="btn btn-ghost" type="button" onClick={() => setLink(null)}>
                {t("common.cancel")}
              </button>
              <button className="btn btn-primary" type="submit">
                {t("common.save")}
              </button>
            </div>
          </form>
        </Modal>
      )}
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
        className="hh-anchor-editor min-h-0 flex-1 overflow-hidden rounded-b-box bg-base-100"
      />
    </div>
  );
}
