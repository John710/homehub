"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { AgentDiagnostic } from "@/components/connections/agent-diagnostic";
import { GeoDatabaseField } from "@/components/connections/geo-database-field";
import { HostIcon } from "@/components/host-icon";
import { ImageField } from "@/components/image-field";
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
  /** Skip TLS certificate verification (the service's own self-signed certificate). */
  allowInsecureTls: boolean;
  /** The stored extras as loaded, preserved across edits (keys the form does not manage). */
  extraRaw: string;
  /** Proxmox API token owner as one field: "root@pam!homehub" (the bare id alone also works). */
  tokenId: string;
  /**
   * CrowdSec machine login/password for the unban action. The login also rides in the
   * extras (not a secret); the password is merged into the encrypted secret server-side.
   */
  machineId: string;
  machinePassword: string;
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
  allowInsecureTls: false,
  extraRaw: "{}",
  tokenId: "",
  machineId: "",
  machinePassword: "",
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
    allowInsecureTls: extra.allowInsecureTls === true,
    extraRaw: JSON.stringify(extra),
    // Legacy two-field saves (tokenUser + tokenId) compose into the single owner field.
    tokenId: (() => {
      const id = typeof extra.tokenId === "string" ? extra.tokenId : "";
      const user = typeof extra.tokenUser === "string" ? extra.tokenUser : "";
      return id.includes("!") || !user || !id ? id : `${user}!${id}`;
    })(),
    machineId: typeof extra.machineId === "string" ? extra.machineId : "",
    machinePassword: "",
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
  const authTypeLabels: Record<AuthType, string> = {
    none: t("connections.authTypeNone"),
    bearer: "Bearer",
    apikey_header: "API-key (header)",
    basic: "Basic",
    token_query: "token (query)",
  };
  const confirm = useConfirm();
  const [connections, setConnections] = useState(initialConnections);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [geoFile, setGeoFile] = useState<File | null>(null);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function onKindChange(kind: Kind) {
    setGeoFile(null);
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
      extraRaw: "{}",
      tokenId: "",
      machineId: "",
      machinePassword: "",
    }));
  }

  function onInfraProvider(providerId: string) {
    setGeoFile(null);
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
      tokenId: prev.tokenId,
      machineId: providerId === "crowdsec" ? prev.machineId : "",
      machinePassword: "",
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
    setGeoFile(null);
    setForm(EMPTY_FORM);
    setEditingId(null);
    setError(null);
  }

  function buildExtra(): Record<string, unknown> {
    // Start from the extras as loaded, so keys this form does not manage survive a save.
    let extra: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(form.extraRaw || "{}") as unknown;
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        extra = parsed as Record<string, unknown>;
      }
    } catch {
      extra = {};
    }
    if (form.name.trim()) extra.name = form.name.trim();
    else delete extra.name;
    if (form.allowInsecureTls) extra.allowInsecureTls = true;
    else delete extra.allowInsecureTls;
    if (form.providerId === "docker") extra.updateInterval = Number(form.updateInterval) || 0;
    else delete extra.updateInterval;
    if (form.providerId === AGENT_PROVIDER_ID) extra.hostType = form.hostType;
    if (form.icon.trim()) extra.icon = form.icon.trim();
    else delete extra.icon;
    if (form.providerId === "proxmox") {
      delete extra.tokenUser;
      if (form.tokenId.trim()) extra.tokenId = form.tokenId.trim();
      else delete extra.tokenId;
    }
    if (form.providerId === "crowdsec") {
      // The login is not a secret and rides in the extras; the password goes into the
      // encrypted secret server-side (see machinePassword in the submit payload).
      if (form.machineId.trim()) extra.machineId = form.machineId.trim();
      else delete extra.machineId;
    }
    switch (form.authType) {
      case "apikey_header":
        if (form.headerName) extra.headerName = form.headerName;
        else delete extra.headerName;
        break;
      case "token_query":
        if (form.paramName) extra.paramName = form.paramName;
        else delete extra.paramName;
        break;
      case "basic":
        if (form.username) extra.username = form.username;
        else delete extra.username;
        break;
    }
    return extra;
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    let savedId = editingId;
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
            ...(form.providerId === "crowdsec" && form.machinePassword
              ? {
                  machineId: form.machineId.trim(),
                  machinePassword: form.machinePassword,
                }
              : {}),
          }),
        });
        if (!res.ok) throw new Error("request failed");
        const { connection } = (await res.json()) as { connection: ConnectionSummary };
        setConnections((prev) => prev.map((c) => (c.id === connection.id ? connection : c)));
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
            ...(form.providerId === "crowdsec" && form.machinePassword
              ? {
                  machineId: form.machineId.trim(),
                  machinePassword: form.machinePassword,
                }
              : {}),
            extra: buildExtra(),
          }),
        });
        if (!res.ok) throw new Error("request failed");
        const { connection } = (await res.json()) as { connection: ConnectionSummary };
        setConnections((prev) => [...prev, connection]);
        savedId = connection.id;
        // If a file fails validation, retry against this saved connection instead
        // of creating another connection or losing the selected file and form.
        setEditingId(connection.id);
      }
      if (geoFile && savedId && form.kind === "infra" && form.providerId === "crowdsec") {
        const upload = await fetch(`/api/connections/${encodeURIComponent(savedId)}/geoip`, {
          method: "PUT",
          headers: { "content-type": "application/octet-stream" },
          body: geoFile,
        });
        if (!upload.ok) {
          const body = (await upload.json().catch(() => ({}))) as { message?: string };
          setError(body.message ?? t("common.genericError"));
          return;
        }
      }
      reset();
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
                      {p.nameKey ? t(p.nameKey) : p.name}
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

        {form.baseUrl.trim().toLowerCase().startsWith("https://") && (
          <label className="flex items-start gap-1.5 text-sm">
            <input
              type="checkbox"
              className="checkbox checkbox-sm mt-0.5"
              checked={form.allowInsecureTls}
              onChange={(e) => set("allowInsecureTls", e.target.checked)}
            />
            <span>
              {t("connections.allowInsecureTls")}
              <span className="block text-base-content/50 text-xs">
                {t("connections.allowInsecureTlsHint")}
              </span>
            </span>
          </label>
        )}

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
        )}

        <div className="flex flex-col gap-2">
          <span className={labelTextClass}>{t("connections.icon")}</span>
          {!form.icon && form.providerId === AGENT_PROVIDER_ID && (
            <div className="flex items-center gap-2 text-base-content/60 text-xs">
              <HostIcon type={form.hostType} className="size-6" />
              {t("connections.iconBuiltin")}
            </div>
          )}
          <ImageField value={form.icon} onChange={(url) => set("icon", url)} />
        </div>

        {selectedPreset ? (
          <p className="text-base-content/60 text-sm">
            {t("connections.authPreset")}: {authTypeLabels[selectedPreset.authType]}
          </p>
        ) : (
          <label className={labelClass}>
            <span className={labelTextClass}>{t("connections.authType")}</span>
            <select
              className={selectClass}
              value={form.authType}
              onChange={(e) => set("authType", e.target.value as AuthType)}
            >
              {(Object.keys(authTypeLabels) as AuthType[]).map((type) => (
                <option key={type} value={type}>
                  {authTypeLabels[type]}
                </option>
              ))}
            </select>
          </label>
        )}

        {/* Proxmox token owner as one field ("root@pam!homehub"): with the bare secret
            it assembles the full header. */}
        {form.providerId === "proxmox" && (
          <label className={labelClass}>
            <span className={labelTextClass}>{t("connections.proxmoxTokenId")}</span>
            <input
              className={inputClass}
              value={form.tokenId}
              onChange={(e) => set("tokenId", e.target.value)}
              placeholder="root@pam!homehub"
            />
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

        {/* A preset may carry its own secret even with authType "none" (3x-ui: login:password
            or a Bearer token, handled by its client) — its secretLabelKey says so. */}
        {(form.authType !== "none" || Boolean(selectedPreset?.secretLabelKey)) && (
          <label className={labelClass}>
            <span className={labelTextClass}>
              {selectedPreset?.secretLabelKey
                ? t(selectedPreset.secretLabelKey)
                : t("connections.secret")}
              {editingId ? ` (${t("connections.secretKeep")})` : ""}
            </span>
            <input
              className={inputClass}
              type="password"
              value={form.secret}
              onChange={(e) => set("secret", e.target.value)}
              placeholder={
                selectedPreset?.secretPlaceholderKey
                  ? t(selectedPreset.secretPlaceholderKey)
                  : selectedPreset?.secretPlaceholder
              }
            />
            {selectedPreset?.secretHelpKey && (
              <span className="text-base-content/60 text-xs">
                {t(selectedPreset.secretHelpKey)}
              </span>
            )}
          </label>
        )}

        {/* CrowdSec machine credentials power the widget's unban button (a separate
            login, unlike the read-only bouncer key above). */}
        {form.providerId === "crowdsec" && (
          <>
            <label className={labelClass}>
              <span className={labelTextClass}>
                {t("connections.providers.crowdsec.machineIdLabel")}
              </span>
              <input
                className={inputClass}
                value={form.machineId}
                onChange={(e) => set("machineId", e.target.value)}
                placeholder="homehub"
              />
            </label>
            <label className={labelClass}>
              <span className={labelTextClass}>
                {t("connections.providers.crowdsec.machinePasswordLabel")}
                {editingId ? ` (${t("connections.secretKeep")})` : ""}
              </span>
              <input
                className={inputClass}
                type="password"
                value={form.machinePassword}
                onChange={(e) => set("machinePassword", e.target.value)}
              />
              <span className="text-base-content/60 text-xs">
                {t("connections.providers.crowdsec.machineHelp")}
              </span>
            </label>
          </>
        )}

        {error && <p className="text-error text-sm">{error}</p>}
        {form.kind === "infra" && form.providerId === "crowdsec" && (
          <GeoDatabaseField
            key={editingId ?? "new"}
            connectionId={editingId}
            file={geoFile}
            onFileChange={setGeoFile}
            pending={pending}
            onBusyChange={setPending}
          />
        )}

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
                {typeof c.extra.icon === "string" && c.extra.icon ? (
                  // biome-ignore lint/performance/noImgElement: the owner-uploaded icon is served by our route
                  <img
                    src={c.extra.icon}
                    alt=""
                    className="size-6 shrink-0 rounded object-contain"
                  />
                ) : c.providerId === AGENT_PROVIDER_ID ? (
                  <HostIcon
                    type={isHostType(c.extra.hostType) ? c.extra.hostType : "server"}
                    className="size-6 shrink-0 text-base-content/70"
                  />
                ) : null}
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">
                    {typeof c.extra.name === "string" && c.extra.name ? c.extra.name : c.providerId}
                    {c.hasSecret ? ` · ${t("connections.hasSecret")}` : ""}
                  </span>
                  <span className="truncate text-base-content/60 text-xs">
                    {c.providerKind === "infra"
                      ? t("connections.kind.infra")
                      : t("connections.kind.app")}{" "}
                    · {c.providerId} · {authTypeLabels[c.authType] ?? c.authType} · {c.baseUrl}
                  </span>
                </div>
              </div>
              <div className="flex gap-1">
                {c.providerId === AGENT_PROVIDER_ID && (
                  <AgentDiagnostic key={c.id + c.baseUrl} id={c.id} />
                )}
                <button
                  type="button"
                  className={ghostButtonClass}
                  onClick={() => {
                    setForm(formFromConnection(c));
                    setGeoFile(null);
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
