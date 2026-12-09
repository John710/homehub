"use client";

import { useState } from "react";
import type { AuthType, ConnectionSummary } from "@/lib/connections";
import { t } from "@/lib/i18n";
import { findInfraProvider, INFRA_PROVIDERS } from "@/lib/infra";
import { findIntegrationPack, INTEGRATION_PACKS } from "@/lib/integrations";

const inputClass =
  "w-full rounded-md border border-black/10 bg-white px-3 py-2 text-sm outline-none focus:border-black/30 dark:border-white/15 dark:bg-white/5 dark:focus:border-white/40";
const labelClass = "flex flex-col gap-1 text-sm";
const buttonClass =
  "rounded-md bg-foreground px-3 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50";
const ghostButtonClass =
  "rounded-md border border-black/10 px-3 py-2 text-sm transition-colors hover:bg-black/5 disabled:opacity-50 dark:border-white/15 dark:hover:bg-white/10";

const AUTH_TYPE_LABELS: Record<AuthType, string> = {
  none: "нет",
  bearer: "Bearer",
  apikey_header: "API-key (header)",
  basic: "Basic",
  token_query: "token (query)",
};

const CUSTOM = "__custom__";

type Kind = "infra" | "pack";
type Preset = (typeof INFRA_PROVIDERS)[number] | (typeof INTEGRATION_PACKS)[number];

interface FormState {
  kind: Kind;
  providerId: string;
  custom: boolean;
  baseUrl: string;
  authType: AuthType;
  secret: string;
  headerName: string;
  paramName: string;
  username: string;
}

const EMPTY_FORM: FormState = {
  kind: "infra",
  providerId: "",
  custom: false,
  baseUrl: "",
  authType: "none",
  secret: "",
  headerName: "",
  paramName: "",
  username: "",
};

function formFromConnection(c: ConnectionSummary): FormState {
  const extra = c.extra as Record<string, unknown>;
  const kind: Kind = c.providerKind === "infra" ? "infra" : "pack";
  const isPreset =
    kind === "infra"
      ? Boolean(findInfraProvider(c.providerId))
      : Boolean(findIntegrationPack(c.providerId));
  return {
    kind,
    providerId: c.providerId,
    custom: kind === "pack" && !isPreset,
    baseUrl: c.baseUrl,
    authType: c.authType,
    secret: "",
    headerName: typeof extra.headerName === "string" ? extra.headerName : "",
    paramName: typeof extra.paramName === "string" ? extra.paramName : "",
    username: typeof extra.username === "string" ? extra.username : "",
  };
}

function kindLabel(kind: string): string {
  return kind === "infra" ? t("connections.kind.infra") : t("connections.kind.app");
}

export function ConnectionsManager({
  initialConnections,
}: {
  initialConnections: ConnectionSummary[];
}) {
  const [connections, setConnections] = useState(initialConnections);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function onKindChange(kind: Kind) {
    setForm((prev) => ({
      ...prev,
      kind,
      providerId: "",
      custom: false,
      baseUrl: "",
      authType: "none",
      headerName: "",
      paramName: "",
      username: "",
    }));
  }

  function onInfraProvider(providerId: string) {
    const provider = findInfraProvider(providerId);
    setForm((prev) => ({
      ...prev,
      providerId,
      custom: false,
      baseUrl: provider?.defaultBaseUrl ?? "",
      authType: provider?.authType ?? "none",
      headerName: provider?.defaultExtra.headerName ?? "",
    }));
  }

  function onPackPreset(choice: string) {
    if (choice === CUSTOM) {
      setForm((prev) => ({ ...prev, custom: true, providerId: "", baseUrl: "" }));
      return;
    }
    const pack = findIntegrationPack(choice);
    setForm((prev) => ({
      ...prev,
      custom: false,
      providerId: choice,
      baseUrl: pack?.defaultBaseUrl ?? "",
      authType: pack?.authType ?? "none",
      headerName: pack?.defaultExtra.headerName ?? "",
    }));
  }

  function reset() {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setError(null);
  }

  function buildExtra(): Record<string, string> {
    switch (form.authType) {
      case "apikey_header":
        return form.headerName ? { headerName: form.headerName } : {};
      case "token_query":
        return form.paramName ? { paramName: form.paramName } : {};
      case "basic":
        return form.username ? { username: form.username } : {};
      default:
        return {};
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      if (editingId) {
        const res = await fetch(`/api/connections/${editingId}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            baseUrl: form.baseUrl,
            authType: form.authType,
            extra: buildExtra(),
            ...(form.secret ? { secret: form.secret } : {}),
          }),
        });
        if (!res.ok) throw new Error("request failed");
        const { connection } = (await res.json()) as { connection: ConnectionSummary };
        setConnections((prev) => prev.map((c) => (c.id === connection.id ? connection : c)));
        reset();
      } else {
        const res = await fetch("/api/connections", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            providerKind: form.kind,
            providerId: form.providerId,
            baseUrl: form.baseUrl,
            authType: form.authType,
            secret: form.secret || undefined,
            extra: buildExtra(),
          }),
        });
        if (!res.ok) throw new Error("request failed");
        const { connection } = (await res.json()) as { connection: ConnectionSummary };
        setConnections((prev) => [...prev, connection]);
        reset();
      }
    } catch {
      setError(t("common.genericError"));
    } finally {
      setPending(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm(t("connections.confirmDelete"))) return;
    const res = await fetch(`/api/connections/${id}`, { method: "DELETE" });
    if (!res.ok) return;
    setConnections((prev) => prev.filter((c) => c.id !== id));
    if (editingId === id) reset();
  }

  const selectedPreset: Preset | undefined =
    form.kind === "infra"
      ? findInfraProvider(form.providerId)
      : form.custom
        ? undefined
        : findIntegrationPack(form.providerId);

  return (
    <div className="flex flex-col gap-6">
      <form
        onSubmit={submit}
        className="flex flex-col gap-3 rounded-xl border border-black/10 p-4 dark:border-white/15"
      >
        <h2 className="text-base font-semibold">
          {editingId ? t("connections.edit") : t("connections.new")}
        </h2>

        {!editingId && (
          <>
            <label className={labelClass}>
              <span className="opacity-70">{t("connections.kind")}</span>
              <select
                className={inputClass}
                value={form.kind}
                onChange={(e) => onKindChange(e.target.value as Kind)}
              >
                <option value="infra">{t("connections.kind.infra")}</option>
                <option value="pack">{t("connections.kind.app")}</option>
              </select>
            </label>

            <div className={labelClass}>
              <label htmlFor="connection-provider" className="opacity-70">
                {t("connections.provider")}
              </label>
              {form.kind === "infra" ? (
                <select
                  id="connection-provider"
                  className={inputClass}
                  value={form.providerId}
                  onChange={(e) => onInfraProvider(e.target.value)}
                  required
                >
                  <option value="">—</option>
                  {INFRA_PROVIDERS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  id="connection-provider"
                  className={inputClass}
                  value={form.custom ? CUSTOM : form.providerId}
                  onChange={(e) => onPackPreset(e.target.value)}
                >
                  <option value="">—</option>
                  {INTEGRATION_PACKS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                  <option value={CUSTOM}>{t("connections.providerCustom")}</option>
                </select>
              )}
            </div>

            {form.kind === "pack" && form.custom && (
              <label className={labelClass}>
                <span className="opacity-70">{t("connections.providerId")}</span>
                <input
                  className={inputClass}
                  value={form.providerId}
                  onChange={(e) => set("providerId", e.target.value)}
                  required
                />
              </label>
            )}
          </>
        )}

        <label className={labelClass}>
          <span className="opacity-70">{t("connections.baseUrl")}</span>
          <input
            className={inputClass}
            value={form.baseUrl}
            onChange={(e) => set("baseUrl", e.target.value)}
            required
          />
        </label>

        {selectedPreset ? (
          <p className="text-sm opacity-60">
            {t("connections.authPreset")}: {AUTH_TYPE_LABELS[selectedPreset.authType]}
          </p>
        ) : (
          <label className={labelClass}>
            <span className="opacity-70">{t("connections.authType")}</span>
            <select
              className={inputClass}
              value={form.authType}
              onChange={(e) => set("authType", e.target.value as AuthType)}
            >
              {(Object.keys(AUTH_TYPE_LABELS) as AuthType[]).map((type) => (
                <option key={type} value={type}>
                  {AUTH_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </label>
        )}

        {/* Имя пользователя нужно только для basic (например, OpenWrt). */}
        {form.authType === "basic" && (
          <label className={labelClass}>
            <span className="opacity-70">{t("connections.username")}</span>
            <input
              className={inputClass}
              value={form.username}
              onChange={(e) => set("username", e.target.value)}
            />
          </label>
        )}

        {/* Свой заголовок/параметр — только для произвольных подключений. */}
        {!selectedPreset && form.authType === "apikey_header" && (
          <label className={labelClass}>
            <span className="opacity-70">{t("connections.headerName")}</span>
            <input
              className={inputClass}
              value={form.headerName}
              onChange={(e) => set("headerName", e.target.value)}
            />
          </label>
        )}
        {!selectedPreset && form.authType === "token_query" && (
          <label className={labelClass}>
            <span className="opacity-70">{t("connections.paramName")}</span>
            <input
              className={inputClass}
              value={form.paramName}
              onChange={(e) => set("paramName", e.target.value)}
            />
          </label>
        )}

        {form.authType !== "none" && (
          <label className={labelClass}>
            <span className="opacity-70">
              {selectedPreset?.secretLabel ?? t("connections.secret")}
              {editingId ? ` (${t("connections.secretKeep")})` : ""}
            </span>
            <input
              className={inputClass}
              type="password"
              value={form.secret}
              onChange={(e) => set("secret", e.target.value)}
              placeholder={selectedPreset?.secretPlaceholder}
            />
            {selectedPreset?.secretHelp && (
              <span className="text-xs opacity-60">{selectedPreset.secretHelp}</span>
            )}
          </label>
        )}

        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

        <div className="flex justify-end gap-2">
          {editingId && (
            <button type="button" className={ghostButtonClass} onClick={reset}>
              {t("connections.cancel")}
            </button>
          )}
          <button type="submit" className={buttonClass} disabled={pending}>
            {editingId ? t("connections.save") : t("connections.create")}
          </button>
        </div>
      </form>

      {connections.length === 0 ? (
        <p className="text-sm opacity-60">{t("connections.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {connections.map((c) => (
            <li
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-black/10 px-3 py-2 dark:border-white/15"
            >
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium">
                  {c.providerId}
                  {c.hasSecret ? ` · ${t("connections.hasSecret")}` : ""}
                </span>
                <span className="truncate text-xs opacity-60">
                  {kindLabel(c.providerKind)} · {c.authType} · {c.baseUrl}
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={ghostButtonClass}
                  onClick={() => {
                    setForm(formFromConnection(c));
                    setEditingId(c.id);
                    setError(null);
                  }}
                >
                  {t("connections.edit")}
                </button>
                <button
                  type="button"
                  className={`${ghostButtonClass} text-red-600 dark:text-red-400`}
                  onClick={() => void remove(c.id)}
                >
                  {t("connections.delete")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
