"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { HostIcon } from "@/components/host-icon";
import { useConfirm } from "@/components/providers/confirm-provider";
import type { AuthType, ConnectionSummary } from "@/lib/connections";
import {
  AGENT_PROVIDER_ID,
  findInfraProvider,
  type HostType,
  INFRA_PROVIDERS,
  isHostType,
} from "@/lib/infra";
import { findIntegrationPack, INTEGRATION_PACKS } from "@/lib/integrations";

const inputClass = "input w-full";
const selectClass = "select w-full";
const labelClass = "flex flex-col gap-1 text-sm";
const labelTextClass = "text-base-content/60";
const buttonClass = "btn btn-primary";
const ghostButtonClass = "btn btn-ghost btn-sm";

const AUTH_TYPE_LABELS: Record<AuthType, string> = {
  none: "нет",
  bearer: "Bearer",
  apikey_header: "API-key (header)",
  basic: "Basic",
  token_query: "token (query)",
};

const CUSTOM = "__custom__";

/** Image update auto-check interval options (minutes; 0 — manually). */
const INTERVAL_OPTIONS = [
  { value: "0", key: "off" },
  { value: "30", key: "30" },
  { value: "60", key: "60" },
  { value: "180", key: "180" },
  { value: "360", key: "360" },
  { value: "720", key: "720" },
  { value: "1440", key: "1440" },
] as const;

type Kind = "infra" | "pack";
type Preset = (typeof INFRA_PROVIDERS)[number] | (typeof INTEGRATION_PACKS)[number];

interface FormState {
  kind: Kind;
  providerId: string;
  custom: boolean;
  name: string;
  baseUrl: string;
  authType: AuthType;
  secret: string;
  headerName: string;
  paramName: string;
  username: string;
  updateInterval: string;
  /** Agent connections: the machine type and an optional custom icon (a data URL). */
  hostType: HostType;
  icon: string;
}

const EMPTY_FORM: FormState = {
  kind: "infra",
  providerId: "",
  custom: false,
  name: "",
  baseUrl: "",
  authType: "none",
  secret: "",
  headerName: "",
  paramName: "",
  username: "",
  updateInterval: "360",
  hostType: "server",
  icon: "",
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
    name: typeof extra.name === "string" ? extra.name : "",
    baseUrl: c.baseUrl,
    authType: c.authType,
    secret: "",
    headerName: typeof extra.headerName === "string" ? extra.headerName : "",
    paramName: typeof extra.paramName === "string" ? extra.paramName : "",
    username: typeof extra.username === "string" ? extra.username : "",
    updateInterval: typeof extra.updateInterval === "number" ? String(extra.updateInterval) : "360",
    hostType: isHostType(extra.hostType) ? extra.hostType : "server",
    icon: typeof extra.icon === "string" ? extra.icon : "",
  };
}

export function ConnectionsManager({
  initialConnections,
}: {
  initialConnections: ConnectionSummary[];
}) {
  const t = useTranslations();
  const confirm = useConfirm();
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
      hostType: "server",
      icon: "",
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
      updateInterval: providerId === "docker" ? prev.updateInterval || "360" : "",
      hostType: "server",
      icon: "",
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

  function buildExtra(): Record<string, unknown> {
    const extra: Record<string, unknown> = {};
    if (form.name.trim()) extra.name = form.name.trim();
    if (form.providerId === "docker") extra.updateInterval = Number(form.updateInterval) || 0;
    if (form.providerId === AGENT_PROVIDER_ID) {
      extra.hostType = form.hostType;
      if (form.icon.startsWith("data:image/")) extra.icon = form.icon;
    }
    switch (form.authType) {
      case "apikey_header":
        if (form.headerName) extra.headerName = form.headerName;
        break;
      case "token_query":
        if (form.paramName) extra.paramName = form.paramName;
        break;
      case "basic":
        if (form.username) extra.username = form.username;
        break;
    }
    return extra;
  }

  function onIconFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 64 * 1024) {
      setError(t("connections.iconTooBig"));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") set("icon", reader.result);
    };
    reader.readAsDataURL(file);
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
    if (!(await confirm({ description: t("connections.confirmDelete"), danger: true }))) return;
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
        className="flex flex-col gap-3 rounded-box border border-base-300 bg-base-100 p-4"
      >
        <h2 className="font-serif text-base font-semibold">
          {editingId ? t("connections.edit") : t("connections.new")}
        </h2>

        {!editingId && (
          <>
            <label className={labelClass}>
              <span className={labelTextClass}>{t("connections.kindLabel")}</span>
              <select
                className={selectClass}
                value={form.kind}
                onChange={(e) => onKindChange(e.target.value as Kind)}
              >
                <option value="infra">{t("connections.kind.infra")}</option>
                <option value="pack">{t("connections.kind.app")}</option>
              </select>
            </label>

            <div className={labelClass}>
              <label htmlFor="connection-provider" className={labelTextClass}>
                {t("connections.provider")}
              </label>
              {form.kind === "infra" ? (
                <select
                  id="connection-provider"
                  className={selectClass}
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
                  className={selectClass}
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
                <span className={labelTextClass}>{t("connections.providerId")}</span>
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
          <span className={labelTextClass}>{t("connections.name")}</span>
          <input
            className={inputClass}
            value={form.name}
            onChange={(e) => set("name", e.target.value)}
          />
        </label>

        <label className={labelClass}>
          <span className={labelTextClass}>{t("connections.baseUrl")}</span>
          <input
            className={inputClass}
            value={form.baseUrl}
            onChange={(e) => set("baseUrl", e.target.value)}
            required
          />
        </label>

        {form.kind === "infra" && form.providerId === "docker" && (
          <label className={labelClass}>
            <span className={labelTextClass}>{t("connections.updateInterval")}</span>
            <select
              className={selectClass}
              value={form.updateInterval}
              onChange={(e) => set("updateInterval", e.target.value)}
            >
              {INTERVAL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {t(`connections.interval.${opt.key}`)}
                </option>
              ))}
            </select>
          </label>
        )}

        {form.kind === "infra" && form.providerId === AGENT_PROVIDER_ID && (
          <>
            <label className={labelClass}>
              <span className={labelTextClass}>{t("connections.hostType")}</span>
              <select
                className={selectClass}
                value={form.hostType}
                onChange={(e) => set("hostType", e.target.value as HostType)}
              >
                {(
                  [
                    ["server", t("connections.host.server")],
                    ["raspberry", t("connections.host.raspberry")],
                    ["nas", t("connections.host.nas")],
                    ["router", t("connections.host.router")],
                    ["pc", t("connections.host.pc")],
                    ["laptop", t("connections.host.laptop")],
                    ["other", t("connections.host.other")],
                  ] as const
                ).map(([type, label]) => (
                  <option key={type} value={type}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-center gap-3">
              {form.icon ? (
                // biome-ignore lint/performance/noImgElement: the owner-uploaded icon is a data URL
                <img src={form.icon} alt="" className="size-8 rounded object-contain" />
              ) : (
                <HostIcon type={form.hostType} className="size-8 text-base-content/70" />
              )}
              <label className={`${ghostButtonClass} cursor-pointer`}>
                {t("connections.iconUpload")}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => onIconFile(e.target.files?.[0])}
                />
              </label>
              {form.icon && (
                <button type="button" className={ghostButtonClass} onClick={() => set("icon", "")}>
                  {t("connections.iconReset")}
                </button>
              )}
            </div>
          </>
        )}

        {selectedPreset ? (
          <p className="text-base-content/60 text-sm">
            {t("connections.authPreset")}: {AUTH_TYPE_LABELS[selectedPreset.authType]}
          </p>
        ) : (
          <label className={labelClass}>
            <span className={labelTextClass}>{t("connections.authType")}</span>
            <select
              className={selectClass}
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

        {/* The username is only needed for basic (for example OpenWrt). */}
        {form.authType === "basic" && (
          <label className={labelClass}>
            <span className={labelTextClass}>{t("connections.username")}</span>
            <input
              className={inputClass}
              value={form.username}
              onChange={(e) => set("username", e.target.value)}
            />
          </label>
        )}

        {/* A custom header/parameter — only for arbitrary connections. */}
        {!selectedPreset && form.authType === "apikey_header" && (
          <label className={labelClass}>
            <span className={labelTextClass}>{t("connections.headerName")}</span>
            <input
              className={inputClass}
              value={form.headerName}
              onChange={(e) => set("headerName", e.target.value)}
            />
          </label>
        )}
        {!selectedPreset && form.authType === "token_query" && (
          <label className={labelClass}>
            <span className={labelTextClass}>{t("connections.paramName")}</span>
            <input
              className={inputClass}
              value={form.paramName}
              onChange={(e) => set("paramName", e.target.value)}
            />
          </label>
        )}

        {form.authType !== "none" && (
          <label className={labelClass}>
            <span className={labelTextClass}>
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
              <span className="text-base-content/60 text-xs">{selectedPreset.secretHelp}</span>
            )}
          </label>
        )}

        {error && <p className="text-error text-sm">{error}</p>}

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
        <p className="text-base-content/60 text-sm">{t("connections.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {connections.map((c) => (
            <li
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-field border border-base-300 px-3 py-2"
            >
              <div className="flex min-w-0 items-center gap-2">
                {c.providerId === AGENT_PROVIDER_ID &&
                  (c.extra.icon ? (
                    // biome-ignore lint/performance/noImgElement: the owner-uploaded icon is a data URL
                    <img
                      src={typeof c.extra.icon === "string" ? c.extra.icon : ""}
                      alt=""
                      className="size-6 shrink-0 rounded object-contain"
                    />
                  ) : (
                    <HostIcon
                      type={isHostType(c.extra.hostType) ? c.extra.hostType : "server"}
                      className="size-6 shrink-0 text-base-content/70"
                    />
                  ))}
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">
                    {typeof c.extra.name === "string" && c.extra.name ? c.extra.name : c.providerId}
                    {c.hasSecret ? ` · ${t("connections.hasSecret")}` : ""}
                  </span>
                  <span className="truncate text-base-content/60 text-xs">
                    {c.providerKind === "infra"
                      ? t("connections.kind.infra")
                      : t("connections.kind.app")}{" "}
                    · {c.providerId} · {c.authType} · {c.baseUrl}
                  </span>
                </div>
              </div>
              <div className="flex gap-1">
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
                  className={`${ghostButtonClass} text-error`}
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
