"use client";

import Link from "next/link";
import { useState } from "react";
import { t } from "@/lib/i18n";
import type { PageSummary } from "@/lib/pages";
import { PAGE_TEMPLATES } from "@/lib/templates";

const inputClass =
  "min-w-0 flex-1 rounded-md border border-black/10 bg-white px-3 py-2 text-sm outline-none focus:border-black/30 dark:border-white/15 dark:bg-white/5 dark:focus:border-white/40";
const primaryButtonClass =
  "rounded-md bg-foreground px-3 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50";
const ghostButtonClass =
  "rounded-md border border-black/10 px-3 py-2 text-sm transition-colors hover:bg-black/5 disabled:opacity-50 dark:border-white/15 dark:hover:bg-white/10";

export function PagesManager({ initialPages }: { initialPages: PageSummary[] }) {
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
        <p className="text-sm opacity-60">{t("pages.empty")}</p>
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
        className={inputClass}
        placeholder={t("pages.titlePlaceholder")}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        required
        maxLength={80}
      />
      <select
        className={inputClass}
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
      {error && <span className="text-sm text-red-600 dark:text-red-400">{error}</span>}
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
    if (!window.confirm(t("pages.confirmDelete"))) return;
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
      <li className="flex flex-wrap items-center gap-2 rounded-md border border-black/10 px-3 py-2 dark:border-white/15">
        <input
          className={inputClass}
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
        {error && <span className="text-sm text-red-600 dark:text-red-400">{error}</span>}
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-center gap-2 rounded-md border border-black/10 px-3 py-2 dark:border-white/15">
      <Link href={`/p/${page.slug}`} className="flex-1 truncate hover:underline">
        {page.icon ? `${page.icon} ` : ""}
        {page.title}
      </Link>
      <div className="flex gap-2">
        <button
          type="button"
          className={ghostButtonClass}
          disabled={!canUp}
          title={t("pages.moveUp")}
          onClick={() => onMove(-1)}
        >
          ↑
        </button>
        <button
          type="button"
          className={ghostButtonClass}
          disabled={!canDown}
          title={t("pages.moveDown")}
          onClick={() => onMove(1)}
        >
          ↓
        </button>
        <button type="button" className={ghostButtonClass} onClick={() => setEditing(true)}>
          {t("pages.rename")}
        </button>
        <button
          type="button"
          className={`${ghostButtonClass} text-red-600 dark:text-red-400`}
          onClick={remove}
          disabled={pending}
        >
          {t("pages.delete")}
        </button>
      </div>
      {error && <span className="text-sm text-red-600 dark:text-red-400">{error}</span>}
    </li>
  );
}
