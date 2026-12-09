"use client";

import { useState } from "react";
import { t } from "@/lib/i18n";
import { INFRA_PROVIDERS } from "@/lib/infra";
import type { WidgetData, WidgetType } from "@/lib/widgets";
import type { ConnectionOption } from "./grid-board";

const inputClass =
  "w-full rounded-md border border-black/10 bg-white px-3 py-2 text-sm outline-none focus:border-black/30 dark:border-white/15 dark:bg-white/5 dark:focus:border-white/40";
const labelClass = "flex flex-col gap-1 text-sm";
const buttonClass =
  "rounded-md bg-foreground px-3 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50";
const ghostButtonClass =
  "rounded-md border border-black/10 px-3 py-2 text-sm transition-colors hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10";

function initialForm(widget: WidgetData): Record<string, string> {
  const get = (key: string) => {
    const value = widget.config[key];
    return value === undefined || value === null ? "" : String(value);
  };
  switch (widget.type) {
    case "link":
      return { url: get("url"), label: get("label"), icon: get("icon") };
    case "note":
      return { text: get("text") };
    case "clock":
      return { tz: get("tz"), format: get("format") || "24" };
    case "iframe":
      return { url: get("url"), title: get("title") };
    case "status":
      return {
        url: get("url"),
        label: get("label"),
        method: get("method") || "GET",
        expectStatus: get("expectStatus") || "200",
      };
    case "api":
      return {
        url: get("url"),
        connectionId: get("connectionId"),
        method: get("method") || "GET",
        body: get("body"),
      };
    case "infra":
      return {
        connectionId: get("connectionId"),
        path: get("path") || "/",
        label: get("label"),
        method: get("method") || "GET",
        expectStatus: get("expectStatus") || "200",
      };
  }
}

function buildConfig(type: WidgetType, form: Record<string, string>): Record<string, unknown> {
  const optional = (value: string) => (value.trim() ? value : undefined);
  switch (type) {
    case "link":
      return { url: form.url, label: optional(form.label), icon: optional(form.icon) };
    case "note":
      return { text: form.text };
    case "clock":
      return { tz: optional(form.tz), format: form.format };
    case "iframe":
      return { url: form.url, title: optional(form.title) };
    case "status":
      return {
        url: form.url,
        label: optional(form.label),
        method: form.method,
        expectStatus: Number(form.expectStatus) || 200,
      };
    case "api":
      return {
        url: form.url,
        method: form.method,
        connectionId: optional(form.connectionId),
        body: optional(form.body),
      };
    case "infra":
      return {
        connectionId: optional(form.connectionId),
        path: form.path || "/",
        label: optional(form.label),
        method: form.method,
        expectStatus: Number(form.expectStatus) || 200,
      };
  }
}

export function WidgetEditor({
  widget,
  connections,
  onClose,
  onSaved,
}: {
  widget: WidgetData;
  connections: ConnectionOption[];
  onClose: () => void;
  onSaved: (widget: WidgetData) => void;
}) {
  const [form, setForm] = useState<Record<string, string>>(() => initialForm(widget));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set(key: string, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const res = await fetch(`/api/widgets/${widget.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ config: buildConfig(widget.type, form) }),
      });
      if (!res.ok) throw new Error("request failed");
      const { widget: updated } = (await res.json()) as { widget: WidgetData };
      onSaved(updated);
    } catch {
      setError(t("common.genericError"));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="widget-no-drag fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <form
        onSubmit={save}
        className="flex w-full max-w-md flex-col gap-3 rounded-lg bg-white p-4 shadow-lg dark:bg-neutral-900"
      >
        <h2 className="text-base font-semibold">{t("builder.edit")}</h2>
        <Fields type={widget.type} form={form} set={set} connections={connections} />
        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={ghostButtonClass} onClick={onClose}>
            {t("builder.cancel")}
          </button>
          <button type="submit" className={buttonClass} disabled={pending}>
            {t("builder.save")}
          </button>
        </div>
      </form>
    </div>
  );
}

function Fields({
  type,
  form,
  set,
  connections,
}: {
  type: WidgetType;
  form: Record<string, string>;
  set: (key: string, value: string) => void;
  connections: ConnectionOption[];
}) {
  switch (type) {
    case "link":
      return (
        <>
          <label className={labelClass}>
            <span className="opacity-70">{t("field.url")}</span>
            <input
              className={inputClass}
              value={form.url}
              onChange={(e) => set("url", e.target.value)}
              required
            />
          </label>
          <label className={labelClass}>
            <span className="opacity-70">{t("field.label")}</span>
            <input
              className={inputClass}
              value={form.label}
              onChange={(e) => set("label", e.target.value)}
            />
          </label>
          <label className={labelClass}>
            <span className="opacity-70">{t("field.icon")}</span>
            <input
              className={inputClass}
              value={form.icon}
              onChange={(e) => set("icon", e.target.value)}
            />
          </label>
        </>
      );
    case "note":
      return (
        <label className={labelClass}>
          <span className="opacity-70">{t("field.text")}</span>
          <textarea
            className={inputClass}
            rows={6}
            value={form.text}
            onChange={(e) => set("text", e.target.value)}
          />
        </label>
      );
    case "clock":
      return (
        <>
          <label className={labelClass}>
            <span className="opacity-70">{t("field.tz")}</span>
            <input
              className={inputClass}
              placeholder="Europe/Moscow"
              value={form.tz}
              onChange={(e) => set("tz", e.target.value)}
            />
          </label>
          <label className={labelClass}>
            <span className="opacity-70">{t("field.format")}</span>
            <select
              className={inputClass}
              value={form.format}
              onChange={(e) => set("format", e.target.value)}
            >
              <option value="24">24</option>
              <option value="12">12</option>
            </select>
          </label>
        </>
      );
    case "iframe":
      return (
        <>
          <label className={labelClass}>
            <span className="opacity-70">{t("field.url")}</span>
            <input
              className={inputClass}
              value={form.url}
              onChange={(e) => set("url", e.target.value)}
              required
            />
          </label>
          <label className={labelClass}>
            <span className="opacity-70">{t("field.title")}</span>
            <input
              className={inputClass}
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
            />
          </label>
        </>
      );
    case "status":
      return (
        <>
          <label className={labelClass}>
            <span className="opacity-70">{t("field.url")}</span>
            <input
              className={inputClass}
              value={form.url}
              onChange={(e) => set("url", e.target.value)}
              required
            />
          </label>
          <label className={labelClass}>
            <span className="opacity-70">{t("field.label")}</span>
            <input
              className={inputClass}
              value={form.label}
              onChange={(e) => set("label", e.target.value)}
            />
          </label>
          <label className={labelClass}>
            <span className="opacity-70">{t("field.method")}</span>
            <select
              className={inputClass}
              value={form.method}
              onChange={(e) => set("method", e.target.value)}
            >
              <option value="GET">GET</option>
              <option value="HEAD">HEAD</option>
            </select>
          </label>
          <label className={labelClass}>
            <span className="opacity-70">{t("field.expectStatus")}</span>
            <input
              className={inputClass}
              type="number"
              min={100}
              max={599}
              value={form.expectStatus}
              onChange={(e) => set("expectStatus", e.target.value)}
            />
          </label>
        </>
      );
    case "api":
      return (
        <>
          <label className={labelClass}>
            <span className="opacity-70">{t("field.url")}</span>
            <input
              className={inputClass}
              value={form.url}
              onChange={(e) => set("url", e.target.value)}
              required
            />
          </label>
          <label className={labelClass}>
            <span className="opacity-70">{t("field.connection")}</span>
            <select
              className={inputClass}
              value={form.connectionId}
              onChange={(e) => set("connectionId", e.target.value)}
            >
              <option value="">{t("field.connectionNone")}</option>
              {connections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.providerId} — {c.baseUrl}
                </option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            <span className="opacity-70">{t("field.method")}</span>
            <select
              className={inputClass}
              value={form.method}
              onChange={(e) => set("method", e.target.value)}
            >
              <option value="GET">GET</option>
              <option value="POST">POST</option>
            </select>
          </label>
          <label className={labelClass}>
            <span className="opacity-70">{t("field.body")}</span>
            <textarea
              className={inputClass}
              rows={3}
              value={form.body}
              onChange={(e) => set("body", e.target.value)}
            />
          </label>
        </>
      );
    case "infra":
      return (
        <>
          <label className={labelClass}>
            <span className="opacity-70">{t("field.connection")}</span>
            <select
              className={inputClass}
              value={form.connectionId}
              onChange={(e) => {
                const id = e.target.value;
                set("connectionId", id);
                const providerId = connections.find((c) => c.id === id)?.providerId;
                const provider = INFRA_PROVIDERS.find((p) => p.id === providerId);
                if (provider && (form.path.trim() === "" || form.path.trim() === "/")) {
                  set("path", provider.statusPath);
                }
              }}
            >
              <option value="">{t("field.connectionNone")}</option>
              {connections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.providerId} — {c.baseUrl}
                </option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            <span className="opacity-70">{t("field.path")}</span>
            <input
              className={inputClass}
              value={form.path}
              onChange={(e) => set("path", e.target.value)}
              placeholder="/api/config"
            />
          </label>
          <label className={labelClass}>
            <span className="opacity-70">{t("field.label")}</span>
            <input
              className={inputClass}
              value={form.label}
              onChange={(e) => set("label", e.target.value)}
            />
          </label>
          <label className={labelClass}>
            <span className="opacity-70">{t("field.method")}</span>
            <select
              className={inputClass}
              value={form.method}
              onChange={(e) => set("method", e.target.value)}
            >
              <option value="GET">GET</option>
              <option value="HEAD">HEAD</option>
            </select>
          </label>
          <label className={labelClass}>
            <span className="opacity-70">{t("field.expectStatus")}</span>
            <input
              className={inputClass}
              type="number"
              min={100}
              max={599}
              value={form.expectStatus}
              onChange={(e) => set("expectStatus", e.target.value)}
            />
          </label>
        </>
      );
  }
}
