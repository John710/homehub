"use client";

/** An optional file on one CrowdSec connection, separate from its API credentials. */
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { type GeoDatabaseStatus, MAX_GEOIP_BYTES } from "@/lib/geoip-types";

export function GeoDatabaseField({
  connectionId,
  file,
  onFileChange,
  pending,
  onBusyChange,
}: {
  connectionId: string | null;
  file: File | null;
  onFileChange: (file: File | null) => void;
  pending: boolean;
  onBusyChange: (busy: boolean) => void;
}) {
  const t = useTranslations("connections.geoip");
  const [status, setStatus] = useState<GeoDatabaseStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reload explicitly retries the status request
  useEffect(() => {
    setStatus(null);
    setError(null);
    if (!connectionId) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await fetch(`/api/connections/${encodeURIComponent(connectionId)}/geoip`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("Status unavailable");
        const body = (await res.json()) as { geoip: GeoDatabaseStatus };
        if (!controller.signal.aborted) setStatus(body.geoip);
      } catch {
        if (!controller.signal.aborted) setError(t("failed"));
      }
    })();
    return () => controller.abort();
  }, [connectionId, reload, t]);

  async function remove() {
    if (!connectionId) return;
    setError(null);
    onBusyChange(true);
    try {
      const res = await fetch(`/api/connections/${encodeURIComponent(connectionId)}/geoip`, {
        method: "DELETE",
      });
      const body = (await res.json()) as { geoip?: GeoDatabaseStatus; message?: string };
      if (!res.ok || !body.geoip) throw new Error(body.message ?? t("failed"));
      setStatus(body.geoip);
      onFileChange(null);
      if (inputRef.current) inputRef.current.value = "";
    } catch (error) {
      setError(error instanceof Error ? error.message : t("failed"));
    } finally {
      onBusyChange(false);
    }
  }

  return (
    <fieldset
      className="flex min-w-0 flex-col gap-2 rounded-box border border-base-300 p-3"
      disabled={pending}
    >
      <legend className="px-1 font-medium text-sm">{t("title")}</legend>
      <p className="text-base-content/60 text-xs">{t("optional")}</p>
      <p className="text-base-content/60 text-xs">
        {t("downloadBefore")}{" "}
        <a
          className="link"
          href="https://ipinfo.io/dashboard/downloads"
          target="_blank"
          rel="noopener noreferrer"
        >
          {t("downloads")}
        </a>{" "}
        {t("downloadAfter")}
      </p>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-base-content/60">{t("file")}</span>
        <input
          ref={inputRef}
          type="file"
          accept=".mmdb"
          className="file-input w-full"
          onChange={(event) => {
            const next = event.target.files?.[0] ?? null;
            setError(null);
            if (
              next &&
              (next.size > MAX_GEOIP_BYTES || !next.name.toLowerCase().endsWith(".mmdb"))
            ) {
              setError(t("fileInvalid", { size: MAX_GEOIP_BYTES / 1024 / 1024 }));
              event.target.value = "";
              onFileChange(null);
              return;
            }
            onFileChange(next);
          }}
        />
      </label>
      {file && <p className="break-all text-xs">{t("selected", { name: file.name })}</p>}
      {status?.available ? (
        <p className="text-base-content/60 text-xs">
          {t("ready", {
            date: status.databaseDate?.slice(0, 10) ?? "",
            size: (status.size / 1024 / 1024).toFixed(1),
          })}
        </p>
      ) : status?.present ? (
        <p className="text-warning text-xs">{t("unreadable")}</p>
      ) : (
        <p className="text-base-content/60 text-xs">
          {connectionId && status === null && !error ? t("loading") : t("missing")}
        </p>
      )}
      {status?.present && (
        <button
          type="button"
          className="btn btn-ghost btn-sm self-start text-error"
          onClick={() => void remove()}
        >
          {t("remove")}
        </button>
      )}
      {error && (
        <p role="alert" className="text-error text-xs">
          {error}
        </p>
      )}
      {error && connectionId && (
        <button
          type="button"
          className="btn btn-ghost btn-sm self-start"
          onClick={() => setReload((value) => value + 1)}
        >
          {t("retry")}
        </button>
      )}
      <a
        className="link self-start text-base-content/60 text-xs"
        href="https://ipinfo.io"
        target="_blank"
        rel="noopener noreferrer"
      >
        {t("attribution")}
      </a>
    </fieldset>
  );
}
