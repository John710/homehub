"use client";

/** A single editable Markdown document; source mode never adds a second preview field. */
import ImageExtension from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { TableKit } from "@tiptap/extension-table";
import { Markdown } from "@tiptap/markdown";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  Bold,
  Code,
  Eye,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  ListTodo,
  Quote,
  Redo2,
  Strikethrough,
  Undo2,
  Upload,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Tooltip } from "@/components/tooltip";
import { normalizeNoteMarkdown } from "@/lib/note-markdown";

const extensions = [
  StarterKit.configure({ underline: false, link: { openOnClick: false } }),
  TaskList,
  TaskItem.configure({ nested: true }),
  TableKit,
  ImageExtension.configure({ inline: true }),
  Markdown,
];

export function NoteEditor({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations();
  const [source, setSource] = useState(false);
  const [linkKind, setLinkKind] = useState<"link" | "image" | null>(null);
  const [url, setUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const sourceRef = useRef(source);
  sourceRef.current = source;
  const emitted = useRef(value);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const uploadController = useRef<AbortController | null>(null);
  useEffect(() => () => uploadController.current?.abort(), []);
  const editor = useEditor({
    extensions,
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    content: normalizeNoteMarkdown(value),
    contentType: "markdown",
    editorProps: {
      attributes: {
        class: "hh-markdown min-h-44 p-3 outline-none",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": t("noteToolbar.textPlaceholder"),
      },
    },
    onUpdate: ({ editor }) => {
      emitted.current = editor.getMarkdown();
      onChangeRef.current(emitted.current);
    },
  });
  useEffect(() => {
    if (!editor || source || value === emitted.current) return;
    emitted.current = value;
    editor.commands.setContent(normalizeNoteMarkdown(value), {
      contentType: "markdown",
      emitUpdate: false,
    });
  }, [editor, source, value]);

  function switchMode() {
    if (source && editor) {
      editor.commands.setContent(normalizeNoteMarkdown(valueRef.current), {
        contentType: "markdown",
        emitUpdate: false,
      });
      emitted.current = editor.getMarkdown();
      onChangeRef.current(emitted.current);
    }
    setSource((v) => !v);
    setLinkKind(null);
  }
  function insertImage(src: string) {
    if (sourceRef.current) {
      const current = valueRef.current;
      const at = textarea.current?.selectionStart ?? current.length;
      const next = `${current.slice(0, at)}![${t("noteToolbar.imageAlt")}](${src})${current.slice(at)}`;
      valueRef.current = next;
      onChangeRef.current(next);
    } else if (editor && !editor.isDestroyed)
      editor
        .chain()
        .focus()
        .setImage({ src, alt: t("noteToolbar.imageAlt") })
        .run();
  }
  async function upload(selected: File) {
    uploadController.current?.abort();
    const controller = new AbortController();
    uploadController.current = controller;
    setUploading(true);
    setUploadError(false);
    try {
      const body = new FormData();
      body.set("file", selected);
      const res = await fetch("/api/uploads", { method: "POST", body, signal: controller.signal });
      if (!res.ok) throw new Error("Upload failed");
      const data = (await res.json()) as { url: string };
      if (!controller.signal.aborted) insertImage(data.url);
    } catch {
      if (!controller.signal.aborted) setUploadError(true);
    } finally {
      if (!controller.signal.aborted) setUploading(false);
    }
  }
  const tools = editor
    ? [
        {
          key: "undo",
          Icon: Undo2,
          run: () => editor.chain().focus().undo().run(),
          disabled: !editor.can().undo(),
        },
        {
          key: "redo",
          Icon: Redo2,
          run: () => editor.chain().focus().redo().run(),
          disabled: !editor.can().redo(),
        },
        {
          key: "bold",
          Icon: Bold,
          run: () => editor.chain().focus().toggleBold().run(),
          active: editor.isActive("bold"),
        },
        {
          key: "italic",
          Icon: Italic,
          run: () => editor.chain().focus().toggleItalic().run(),
          active: editor.isActive("italic"),
        },
        {
          key: "strike",
          Icon: Strikethrough,
          run: () => editor.chain().focus().toggleStrike().run(),
          active: editor.isActive("strike"),
        },
        ...([1, 2, 3] as const).map((level, index) => ({
          key: `h${level}`,
          Icon: [Heading1, Heading2, Heading3][index],
          run: () => editor.chain().focus().toggleHeading({ level }).run(),
          active: editor.isActive("heading", { level }),
        })),
        {
          key: "bulletList",
          Icon: List,
          run: () => editor.chain().focus().toggleBulletList().run(),
          active: editor.isActive("bulletList"),
        },
        {
          key: "orderedList",
          Icon: ListOrdered,
          run: () => editor.chain().focus().toggleOrderedList().run(),
          active: editor.isActive("orderedList"),
        },
        {
          key: "checklist",
          Icon: ListTodo,
          run: () => editor.chain().focus().toggleTaskList().run(),
          active: editor.isActive("taskList"),
        },
        {
          key: "quote",
          Icon: Quote,
          run: () => editor.chain().focus().toggleBlockquote().run(),
          active: editor.isActive("blockquote"),
        },
        {
          key: "code",
          Icon: Code,
          run: () => editor.chain().focus().toggleCode().run(),
          active: editor.isActive("code"),
        },
        {
          key: "link",
          Icon: Link2,
          run: () => {
            setLinkKind("link");
            setUrl(editor.getAttributes("link").href ?? "");
          },
        },
        {
          key: "image",
          Icon: ImageIcon,
          run: () => {
            setLinkKind("image");
            setUrl("");
          },
        },
      ]
    : [];
  return (
    <div className="relative overflow-hidden rounded-box border border-base-300 bg-base-100">
      <div className="flex min-h-10 items-center justify-between gap-2 border-b border-base-300 p-1">
        <div className="flex min-w-0 flex-wrap gap-0.5">
          {!source &&
            tools.map(({ key, Icon, run, disabled, active }) => (
              <Tooltip key={key} label={t(`noteToolbar.${key}`)}>
                <button
                  type="button"
                  className={`btn btn-square btn-sm ${active ? "btn-active" : "btn-ghost"}`}
                  disabled={disabled}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={run}
                  aria-label={t(`noteToolbar.${key}`)}
                  aria-pressed={active}
                >
                  <Icon className="size-4" />
                </button>
              </Tooltip>
            ))}
          <Tooltip label={t("noteToolbar.uploadImage")}>
            <button
              type="button"
              className="btn btn-square btn-ghost btn-sm"
              disabled={uploading}
              onClick={() => file.current?.click()}
              aria-label={t("noteToolbar.uploadImage")}
            >
              <Upload className="size-4" />
            </button>
          </Tooltip>
          <input
            ref={file}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const selected = e.target.files?.[0];
              e.target.value = "";
              if (selected) void upload(selected);
            }}
          />
        </div>
        <Tooltip label={t(source ? "noteToolbar.viewPreview" : "noteToolbar.viewCode")}>
          <button
            type="button"
            className="btn btn-square btn-ghost btn-sm shrink-0 self-start"
            onClick={switchMode}
            aria-label={t(source ? "noteToolbar.viewPreview" : "noteToolbar.viewCode")}
            aria-pressed={source}
          >
            {source ? <Eye className="size-4" /> : <Code className="size-4" />}
          </button>
        </Tooltip>
      </div>
      {linkKind && (
        <div className="flex items-center gap-2 border-b border-base-300 p-2">
          <input
            type="url"
            className="input input-sm min-w-0 flex-1"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://"
            aria-label={t("noteToolbar.url")}
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!/^(https?:\/\/|\/(?!\/))/i.test(url.trim())}
            onClick={() => {
              if (linkKind === "image") insertImage(url.trim());
              else
                editor?.chain().focus().extendMarkRange("link").setLink({ href: url.trim() }).run();
              setLinkKind(null);
            }}
          >
            {t("common.apply")}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLinkKind(null)}>
            {t("common.cancel")}
          </button>
        </div>
      )}
      {source ? (
        <textarea
          ref={textarea}
          className="textarea min-h-44 w-full rounded-none border-0 font-mono text-sm"
          value={value}
          aria-label={t("noteToolbar.viewCode")}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <EditorContent editor={editor} className="max-h-80 overflow-y-auto" />
      )}
      {uploadError && (
        <p role="alert" className="px-3 py-1 text-error text-xs">
          {t("common.genericError")}
        </p>
      )}
    </div>
  );
}
