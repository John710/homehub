"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { useConfirm } from "@/components/providers/confirm-provider";
import { Tooltip } from "@/components/tooltip";
import { Link } from "@/i18n/navigation";
import type { PageSummary } from "@/lib/pages";
import { PAGE_TEMPLATES } from "@/lib/templates";

const inputClass = "input w-full";
const selectClass = "select w-full";
const primaryButtonClass = "btn btn-primary";
const ghostButtonClass = "btn btn-ghost btn-sm";

export function PagesManager({ initialPages }: { initialPages: PageSummary[] }) {
  const t = useTranslations();
  const [pages, setPages] = useState<PageSummary[]>(initialPages);

  async function move(id: string, dir: -1 | 1) {
    const index = pages.findIndex((p) => p.id === id);
    const target = index + dir;
    if (index < 0 || target < 0 || target >= pages.length) return;
    const next = [...pages];
    const swapped = next[index];
    next[index] = next[target];
    next[target] = swapped;
    setPages(next);
    await fetch("/api/pages/reorder", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ids: next.map((p) => p.id) }),
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <CreatePageForm onCreated={(created) => setPages((prev) => [...prev, created])} />

      {pages.length === 0 ? (
        <p className="text-base-content/60 text-sm">{t("pages.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {pages.map((item, index) => (
            <PageRow
              key={item.id}
              page={item}
              canUp={index > 0}
              canDown={index < pages.length - 1}
              onMove={(dir) => void move(item.id, dir)}
              onRenamed={(updated) =>
                setPages((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
              }
              onDeleted={(id) => setPages((prev) => prev.filter((x) => x.id !== id))}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function CreatePageForm({ onCreated }: { onCreated: (page: PageSummary) => void }) {
  const t = useTranslations();
  const [title, setTitle] = useState("");
  const [template, setTemplate] = useState("blank");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const res = await fetch("/api/pages", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, template }),
      });
      if (!res.ok) throw new Error("request failed");
      const { page } = (await res.json()) as { page: PageSummary };
      onCreated(page);
      setTitle("");
    } catch {
      setError(t("common.genericError"));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <input
        className={`${inputClass} max-w-xs`}
        placeholder={t("pages.titlePlaceholder")}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        required
        maxLength={80}
      />
      <select
        className={`${selectClass} max-w-48`}
        value={template}
        onChange={(e) => setTemplate(e.target.value)}
        aria-label={t("pages.template")}
        title={t("pages.template")}
      >
        {PAGE_TEMPLATES.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>
      <button className={primaryButtonClass} type="submit" disabled={pending}>
        {pending ? t("pages.creating") : t("pages.create")}
      </button>
      {error && <span className="text-error text-sm">{error}</span>}
    </form>
  );
}

function PageRow({
  page,
  canUp,
  canDown,
  onMove,
  onRenamed,
  onDeleted,
}: {
  page: PageSummary;
  canUp: boolean;
  canDown: boolean;
  onMove: (dir: -1 | 1) => void;
  onRenamed: (page: PageSummary) => void;
  onDeleted: (id: string) => void;
}) {
  const t = useTranslations();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(page.title);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    setPending(true);
    try {
      const res = await fetch(`/api/pages/${page.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title }),
      });
      if (!res.ok) throw new Error("request failed");
      const { page: updated } = (await res.json()) as { page: PageSummary };
      onRenamed(updated);
      setEditing(false);
    } catch {
      setError(t("common.genericError"));
    } finally {
      setPending(false);
    }
  }

  async function remove() {
    if (!(await confirm({ description: t("pages.confirmDelete"), danger: true }))) return;
    setError(null);
    setPending(true);
    try {
      const res = await fetch(`/api/pages/${page.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("request failed");
      onDeleted(page.id);
    } catch {
      setError(t("common.genericError"));
      setPending(false);
    }
  }

  if (editing) {
    return (
      <li className="flex flex-wrap items-center gap-2 rounded-field border border-base-300 px-3 py-2">
        <input
          className={`${inputClass} max-w-xs`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
        />
        <button
          type="button"
          className={primaryButtonClass}
          onClick={save}
          disabled={pending || title.trim().length === 0}
        >
          {pending ? t("pages.saving") : t("pages.save")}
        </button>
        <button
          type="button"
          className={ghostButtonClass}
          onClick={() => {
            setEditing(false);
            setTitle(page.title);
            setError(null);
          }}
        >
          {t("pages.cancel")}
        </button>
        {error && <span className="text-error text-sm">{error}</span>}
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-field border border-base-300 px-3 py-2">
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <Link href={`/p/${page.slug}`} className="link-hover truncate">
          {page.icon ? `${page.icon} ` : ""}
          {page.title}
        </Link>
        {page.isStart && (
          <span className="badge badge-primary badge-sm shrink-0">{t("pages.start")}</span>
        )}
      </span>
      <div className="flex gap-1">
        <Tooltip label={t("pages.moveUp")}>
          <button
            type="button"
            className={ghostButtonClass}
            disabled={!canUp}
            onClick={() => onMove(-1)}
          >
            ↑
          </button>
        </Tooltip>
        <Tooltip label={t("pages.moveDown")}>
          <button
            type="button"
            className={ghostButtonClass}
            disabled={!canDown}
            onClick={() => onMove(1)}
          >
            ↓
          </button>
        </Tooltip>
        <button type="button" className={ghostButtonClass} onClick={() => setEditing(true)}>
          {t("pages.rename")}
        </button>
        {!page.isStart && (
          <button
            type="button"
            className={`${ghostButtonClass} text-error`}
            onClick={() => void remove()}
          >
            {t("pages.delete")}
          </button>
        )}
      </div>
      {error && <span className="text-error text-sm">{error}</span>}
    </li>
  );
}
