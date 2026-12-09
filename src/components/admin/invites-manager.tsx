"use client";

import { useState } from "react";
import { t } from "@/lib/i18n";
import type { InviteSummary } from "@/lib/invites";

const inputClass =
  "w-full rounded-md border border-black/10 bg-white px-3 py-2 text-sm outline-none focus:border-black/30 dark:border-white/15 dark:bg-white/5 dark:focus:border-white/40";
const labelClass = "flex flex-col gap-1 text-sm";
const buttonClass =
  "rounded-md bg-foreground px-3 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50";
const ghostButtonClass =
  "rounded-md border border-black/10 px-3 py-2 text-sm transition-colors hover:bg-black/5 disabled:opacity-50 dark:border-white/15 dark:hover:bg-white/10";

const STATUS_LABELS = {
  active: "invites.statusActive",
  used: "invites.statusUsed",
  expired: "invites.statusExpired",
} as const;

export function InvitesManager({ initialInvites }: { initialInvites: InviteSummary[] }) {
  const [invites, setInvites] = useState(initialInvites);
  const [role, setRole] = useState("user");
  const [days, setDays] = useState("0");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const res = await fetch("/api/invites", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ role, expiresInDays: Number(days) || 0 }),
      });
      if (!res.ok) throw new Error("request failed");
      const { invite } = (await res.json()) as { invite: InviteSummary };
      setInvites((prev) => [invite, ...prev]);
    } catch {
      setError(t("common.genericError"));
    } finally {
      setPending(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm(t("invites.confirmDelete"))) return;
    const res = await fetch(`/api/invites?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!res.ok) return;
    setInvites((prev) => prev.filter((i) => i.id !== id));
  }

  return (
    <div className="flex flex-col gap-6">
      <form
        onSubmit={create}
        className="flex flex-wrap items-end gap-3 rounded-xl border border-black/10 p-4 dark:border-white/15"
      >
        <label className={labelClass}>
          <span className="opacity-70">{t("invites.role")}</span>
          <select className={inputClass} value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="user">{t("invites.roleUser")}</option>
            <option value="admin">{t("invites.roleAdmin")}</option>
          </select>
        </label>
        <label className={labelClass}>
          <span className="opacity-70">{t("invites.expiresDays")}</span>
          <input
            className={inputClass}
            type="number"
            min={0}
            value={days}
            onChange={(e) => setDays(e.target.value)}
          />
        </label>
        <button type="submit" className={buttonClass} disabled={pending}>
          {t("invites.create")}
        </button>
        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      </form>

      {invites.length === 0 ? (
        <p className="text-sm opacity-60">{t("invites.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {invites.map((inv) => (
            <li
              key={inv.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-black/10 px-3 py-2 dark:border-white/15"
            >
              <div className="flex min-w-0 flex-col">
                <code className="truncate text-sm">{inv.code}</code>
                <span className="text-xs opacity-60">
                  {inv.role} · {t(STATUS_LABELS[inv.status])}
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={ghostButtonClass}
                  onClick={() => void navigator.clipboard.writeText(inv.code)}
                >
                  {t("invites.copy")}
                </button>
                <button
                  type="button"
                  className={`${ghostButtonClass} text-red-600 dark:text-red-400`}
                  onClick={() => void remove(inv.id)}
                >
                  {t("invites.delete")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
