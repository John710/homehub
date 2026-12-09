"use client";

import { useState } from "react";
import { t } from "@/lib/i18n";

type Mode = "open" | "invite" | "closed";

const inputClass =
  "w-full rounded-md border border-black/10 bg-white px-3 py-2 text-sm outline-none focus:border-black/30 dark:border-white/15 dark:bg-white/5 dark:focus:border-white/40";
const labelClass = "flex flex-col gap-1 text-sm";
const buttonClass =
  "rounded-md bg-foreground px-3 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50";

export function SettingsForm({ initialMode }: { initialMode: Mode }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setSaved(false);
    setError(null);
    try {
      const res = await fetch("/api/settings/registration", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      if (!res.ok) throw new Error("request failed");
      setSaved(true);
    } catch {
      setError(t("common.genericError"));
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={save}
      className="flex flex-col gap-3 rounded-xl border border-black/10 p-4 dark:border-white/15"
    >
      <label className={labelClass}>
        <span className="opacity-70">{t("settings.registration")}</span>
        <select
          className={inputClass}
          value={mode}
          onChange={(e) => {
            setMode(e.target.value as Mode);
            setSaved(false);
          }}
        >
          <option value="open">{t("settings.mode.open")}</option>
          <option value="invite">{t("settings.mode.invite")}</option>
          <option value="closed">{t("settings.mode.closed")}</option>
        </select>
      </label>

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      <div className="flex items-center gap-3">
        <button className={buttonClass} type="submit" disabled={pending}>
          {t("settings.save")}
        </button>
        {saved && (
          <span className="text-sm text-green-600 dark:text-green-400">{t("settings.saved")}</span>
        )}
      </div>
    </form>
  );
}
