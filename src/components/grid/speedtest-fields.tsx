"use client";

import { useTranslations } from "next-intl";
/** Provider and node selection; the server catalogue is loaded only for LibreSpeed. */
import { useEffect, useState } from "react";

export function SpeedtestFields({
  form,
  set,
}: {
  form: Record<string, string>;
  set: (key: string, value: string) => void;
}) {
  const t = useTranslations("speedtest");
  const provider = form.provider || "cloudflare";
  const serverId = form.serverId || "auto";
  const [servers, setServers] = useState<{ id: string; name: string }[]>([]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt explicitly retries a failed catalogue request
  useEffect(() => {
    if (provider !== "librespeed") return;
    const controller = new AbortController();
    setFailed(false);
    void fetch("/api/speedtest?op=servers", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("Catalogue unavailable");
        const data = (await res.json()) as { servers: { id: string; name: string }[] };
        if (!controller.signal.aborted) setServers(data.servers);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [provider, attempt]);
  return (
    <>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-base-content/60">{t("provider")}</span>
        <select
          className="select w-full"
          value={provider}
          onChange={(e) => {
            set("provider", e.target.value);
            set("serverId", "auto");
          }}
        >
          <option value="cloudflare">Cloudflare</option>
          <option value="librespeed">LibreSpeed</option>
        </select>
      </label>
      {provider === "cloudflare" ? (
        <p className="text-base-content/60 text-xs">{t("cloudflareRouting")}</p>
      ) : (
        <>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-base-content/60">{t("server")}</span>
            <select
              className="select w-full"
              value={serverId}
              onChange={(e) => set("serverId", e.target.value)}
            >
              <option value="auto">{t("autoServer")}</option>
              <option value="custom">{t("customServer")}</option>
              {serverId !== "auto" &&
                serverId !== "custom" &&
                !servers.some((s) => s.id === serverId) && (
                  <option value={serverId}>{t("savedServer", { id: serverId })}</option>
                )}
              {servers.map((server) => (
                <option key={server.id} value={server.id}>
                  {server.name}
                </option>
              ))}
            </select>
          </label>
          {failed && (
            <p role="alert" className="text-error text-xs">
              {t("catalogueError")}{" "}
              <button type="button" className="link" onClick={() => setAttempt((v) => v + 1)}>
                {t("retry")}
              </button>
            </p>
          )}
          {serverId === "custom" && (
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-base-content/60">{t("serverUrl")}</span>
              <input
                type="url"
                className="input w-full"
                placeholder="https://speed.example.com/backend/"
                value={form.serverUrl ?? ""}
                onChange={(e) => set("serverUrl", e.target.value)}
              />
            </label>
          )}
        </>
      )}
    </>
  );
}
