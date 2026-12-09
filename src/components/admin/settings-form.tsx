"use client";

import { useState } from "react";
import { useT } from "@/components/providers/i18n-provider";

type Mode = "open" | "invite" | "closed";

const selectClass = "select w-full max-w-md";
const labelClass = "flex flex-col gap-1 text-sm";
const buttonClass = "btn btn-primary";

export function SettingsForm({ initialMode }: { initialMode: Mode }) {
  const t = useT();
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
      className="flex flex-col gap-3 rounded-box border border-base-300 bg-base-100 p-4"
    >
      <label className={labelClass}>
        <span className="text-base-content/60">{t("settings.registration")}</span>
        <select
          className={selectClass}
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

      {error && <p className="text-error text-sm">{error}</p>}

      <div className="flex items-center gap-3">
        <button className={buttonClass} type="submit" disabled={pending}>
          {t("settings.save")}
        </button>
        {saved && <span className="text-success text-sm">{t("settings.saved")}</span>}
      </div>
    </form>
  );
}
